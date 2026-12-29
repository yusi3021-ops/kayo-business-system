const cron = require('node-cron');
const { runScheduledClosingCatchup } = require('../controllers/closingController');
const { scanSupplierPayableReminders } = require('../utilities/notifications');

function startScheduler() {
  // Run every 5 minutes to catch ANY flexible business-day boundary (e.g., 18:00, 00:00, 08:30)
  // Idempotent — never duplicates a closing snapshot.
  cron.schedule('*/5 * * * *', async () => {
    try {
      await runScheduledClosingCatchup();
    } catch (err) {
      console.error('[CRON CLOSING ERROR]', err.message);
    }
  });

  // Check supplier payable due dates & overdue reminders every hour
  cron.schedule('0 * * * *', async () => {
    try {
      await scanSupplierPayableReminders();
    } catch (err) {
      console.error('[CRON PAYABLE REMINDER ERROR]', err.message);
    }
  });

  // Immediate catch-up on startup (safe & idempotent)
  setTimeout(async () => {
    try {
      await runScheduledClosingCatchup();
      await scanSupplierPayableReminders();
    } catch (err) {
      console.error('[STARTUP CATCHUP ERROR]', err.message);
    }
  }, 5000);

  console.log('[SCHEDULER] Business-day closing & supplier reminder jobs active.');
}

module.exports = { startScheduler };
