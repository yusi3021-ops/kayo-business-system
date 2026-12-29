const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { startScheduler } = require('./jobs/scheduler');

async function bootstrap() {
  try {
    await connectDB();
    startScheduler();
    app.listen(env.port, () => {
      console.log(`
╔══════════════════════════════════════════════════════════╗
║   KAYO BUSINESS SYSTEM — BACKEND API                     ║
║   Status:   Running on http://localhost:${env.port}             ║
║   Currency: ETB (Single Currency, No Tax/VAT)            ║
║   Database: MongoDB Atlas                                ║
║   TZ Rule:  Flexible Business Day (Africa/Addis_Ababa)   ║
╚══════════════════════════════════════════════════════════╝
      `);
    });
  } catch (err) {
    console.error('\n[STARTUP FAILED]', err.message);
    console.error(
      '\n>>> Please set a valid MongoDB Atlas connection string in backend/.env:\n' +
      '    MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/kayo_business?retryWrites=true&w=majority\n'
    );
    process.exit(1);
  }
}

bootstrap();
