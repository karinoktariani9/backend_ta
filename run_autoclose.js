const { checkAndProcessLaporan } = require('./scheduler');
checkAndProcessLaporan().then(() => {
  console.log('Selesai');
  setTimeout(() => process.exit(), 2000);
});
