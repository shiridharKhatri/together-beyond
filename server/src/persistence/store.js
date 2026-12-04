import { promises as fs } from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from '../config/env.js';

const schema = new mongoose.Schema({
  _id: String, version: Number, chapter: String, seed: Number, checkpoint: Number, solved: [String], completed: Boolean,
  players: [{ _id: false, name: String, char: String }],
}, { timestamps: true, versionKey: false });
schema.index({ updatedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 }); // abandoned adventures are forgotten after ~6 months

export const isAdventureId = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id); // also what keeps ids safe as file names and query values

class MongoStore {
  kind = 'mongodb';
  constructor(model) { this.model = model; }
  load(id) { return isAdventureId(id) ? this.model.findById(id).lean() : null; }
  save(id, data) { return this.model.findByIdAndUpdate(id, { $set: data }, { upsert: true }); }
  close() { return mongoose.disconnect(); }
}
class FileStore {
  kind = 'files';
  file(id) { return path.join(config.dataDir, `${id}.json`); }
  async load(id) {
    if (!isAdventureId(id)) return null;
    try { return JSON.parse(await fs.readFile(this.file(id), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error('save file is corrupted'); }
  }
  async save(id, data) { await fs.mkdir(config.dataDir, { recursive: true }); const f = this.file(id); await fs.writeFile(`${f}.tmp`, JSON.stringify(data)); await fs.rename(`${f}.tmp`, f); }
  async close() {}
}

export let store = new FileStore();
export async function connectStore() {
  if (!config.mongoUri) return store;
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 2500 });
    store = new MongoStore(mongoose.model('Adventure', schema));
  } catch (e) {
    if (config.production) throw e; // never silently lose the configured database in production
    console.warn(`MongoDB unavailable (${e.name}); saving adventures as files in ${config.dataDir}`);
  }
  return store;
}
