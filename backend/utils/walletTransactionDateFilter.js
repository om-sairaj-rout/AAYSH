const { startOfDayIST, endOfDayIST, parseISTDate } = require("./dateTime");

const resolveWalletCreatedAtRange = (fromDate, toDate) => {
  if (!fromDate && !toDate) return null;

  const range = {};
  if (fromDate) {
    const start = parseISTDate(fromDate) || startOfDayIST(fromDate);
    if (start) range.$gte = start;
  }
  if (toDate) {
    const end = endOfDayIST(parseISTDate(toDate) || toDate);
    if (end) range.$lte = end;
  }
  return Object.keys(range).length ? range : null;
};

module.exports = { resolveWalletCreatedAtRange };