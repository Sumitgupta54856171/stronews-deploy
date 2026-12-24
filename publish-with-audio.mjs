import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";
import mongoose from "mongoose";

const service = new URL(process.env.TTS_SERVICE_URL);
const token = process.env.TTS_SERVICE_TOKEN;
if (!token || process.env.TTS_ENABLE_HINGLISH !== "1" || !process.env.MONGODB_URI) {
  throw new Error("Configure MongoDB and bilingual narration before starting the publication worker.");
}
await mongoose.connect(process.env.MONGODB_URI);
const database = mongoose.connection.db;
const articles = database.collection("newsarticles");
const audio = new mongoose.mongo.GridFSBucket(database, { bucketName: "newsAudio" });
const worker = randomUUID();

async function ensureAudio(article, language, script) {
  const filename = `${article.slug}/${language}.mp3`;
  if (await audio.find({ filename }).hasNext()) return true;
  const signal = AbortSignal.timeout(60_000);
  const authorization = `Bearer ${token}`;
  const response = await fetch(new URL("/v1/narration", service), {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({
      language,
      script,
      ...(language === "hi-Latn" ? { engine: article.publication?.hinglishEngine === "indic" ? "indic" : "edge", edge_voice: "hi-IN-SwaraNeural" } : {}),
    }),
    redirect: "error",
    signal,
  });
  if (response.status === 202 || response.status === 429) return false;
  if (!response.ok) throw new Error(`Narration returned HTTP ${response.status}`);
  const { track } = await response.json();
  if (typeof track !== "string" || !/^[a-f0-9]{64}$/.test(track)) throw new Error("Invalid audio track");
  const mp3 = await fetch(new URL(`/v1/audio/${track}`, service), {
    headers: { Authorization: authorization },
    redirect: "error",
    signal,
  });
  if (!mp3.ok || !mp3.body || !mp3.headers.get("content-type")?.startsWith("audio/mpeg")) {
    throw new Error("Could not retrieve completed narration");
  }

  const upload = audio.openUploadStream(filename, { metadata: { contentType: "audio/mpeg", language } });
  try {
    await pipeline(Readable.fromWeb(mp3.body), upload);
  } catch (error) {
    await audio.delete(upload.id).catch(() => {});
    throw error;
  }
  return true;
}

async function processArticle() {
  const now = new Date();
  const article = await articles.findOneAndUpdate({
    "publication.state": { $in: ["english", "hinglish"] },
    $or: [
      { "publication.worker": worker },
      { "publication.lease": { $exists: false } },
      { "publication.lease": { $lte: now } },
    ],
  }, {
    $set: { "publication.worker": worker, "publication.lease": new Date(now.getTime() + 120_000) },
  }, { sort: { createdAt: 1 }, returnDocument: "after" });
  if (!article) return;

  const { state, english, hinglish, failures = 0 } = article.publication;
  const filter = { _id: article._id, "publication.worker": worker, "publication.state": state };
  try {
    const ready = await ensureAudio(article, state === "english" ? "en" : "hi-Latn", state === "english" ? english : hinglish);
    if (!ready) {
      if (failures) await articles.updateOne(filter, { $unset: { "publication.failures": "" } });
      return;
    }

    const updatedAt = new Date();
    if (state === "english") {
      await articles.updateOne(filter, {
        $set: { "publication.state": "hinglish", updatedAt },
        $unset: { "publication.failures": "" },
      });
    } else {
      const publishedAt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(updatedAt);
      await articles.updateOne(filter, {
        $set: {
          publication: { state: "published" },
          publishedAt,
          publishedDate: updatedAt.toISOString(),
          updatedAt,
        },
      });
    }
  } catch (error) {
    console.error(`Could not prepare ${state} narration:`, error.message);
    if (failures >= 7) {
      await articles.updateOne(filter, {
        $set: {
          "publication.state": "failed",
          "publication.error": state === "english" ? "English audio couldn’t be prepared." : "Hinglish audio couldn’t be prepared.",
          updatedAt: new Date(),
        },
        $unset: { "publication.failures": "", "publication.worker": "", "publication.lease": "" },
      });
    } else {
      await articles.updateOne(filter, { $inc: { "publication.failures": 1 } });
    }
  }
}

for (;;) {
  try {
    await processArticle();
  } catch (error) {
    console.error("Could not check the publication queue:", error.message);
  }
  await wait(8_000);
}
