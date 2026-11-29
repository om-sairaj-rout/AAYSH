const isDelhiveryCourierName = (name) =>
  String(name || "").trim().toLowerCase().includes("delhivery");

module.exports = {
  isDelhiveryCourierName,
};