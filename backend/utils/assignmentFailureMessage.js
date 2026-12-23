/**
 * Derive a user-safe top-level assignment failure message from per-row errors.
 */
const collectAssignmentErrors = (entries = []) => {
  const errors = [];
  for (const entry of entries) {
    if (!entry) continue;
    const text = String(entry.error || "").trim();
    if (text) errors.push(text);
  }
  return errors;
};

const resolveAssignmentFailureMessage = (
  entries = [],
  fallback = "No shipments could be assigned."
) => {
  const errors = collectAssignmentErrors(entries);
  if (!errors.length) {
    return fallback;
  }
  const unique = [...new Set(errors)];
  if (unique.length === 1) {
    return unique[0];
  }
  const count = errors.length;
  const noun = count === 1 ? "shipment" : "shipments";
  const preview = unique.slice(0, 3).join("; ");
  const more =
    unique.length > 3 ? ` (${unique.length - 3} additional failure reason(s).)` : "";
  return `${count} ${noun} could not be assigned. ${preview}${more} See data[].error for details.`;
};

module.exports = {
  collectAssignmentErrors,
  resolveAssignmentFailureMessage,
};