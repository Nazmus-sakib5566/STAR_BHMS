import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { app } from './app.js';

try {
  await connectDb();
} catch (err) {
  console.error(`Could not connect to MongoDB: ${err.message}`);
  console.error('Check MONGODB_URI, the database user, and Atlas > Network Access (your IP address).');
  process.exit(1);
}

app.listen(env.port, (err) => {
  if (err) {
    console.error(`Could not start on port ${env.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`STAR Buying House is running: http://localhost:${env.port}`);
});
