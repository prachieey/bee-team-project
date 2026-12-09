// config/db.js
// Mongoose connection with serverless-safe connection caching and graceful error handling
// Demonstrates: Node.js async patterns, EventEmitter, non-blocking I/O (Lecture 28-30)

const mongoose = require('mongoose');

let cachedPromise = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!cachedPromise) {
    cachedPromise = mongoose
      .connect(process.env.MONGO_URI)
      .then((conn) => {
        console.log(`✅ MongoDB connected: ${conn.connection.host}`);
        return conn.connection;
      })
      .catch((err) => {
        cachedPromise = null;
        console.error(`❌ MongoDB connection error: ${err.message}`);
        if (!process.env.VERCEL) {
          process.exit(1); // Exit process on local startup failure
        }
        throw err;
      });
  }

  return cachedPromise;
};

// Mongoose connection events (EventEmitter pattern – Lecture 29)
mongoose.connection.on('disconnected', () => {
  cachedPromise = null;
  console.warn('⚠️  MongoDB disconnected');
});

mongoose.connection.on('reconnected', () => {
  console.log('🔄 MongoDB reconnected');
});

module.exports = connectDB;
