const Awb = require("../../models/awb/awb.model");
const {
  AWB_ACTIVE_CATEGORIES,
  AWB_CATEGORY_LABELS,
} = require("../../constants/awbCategories");
const { parseAwbUploadSheetBuffer } = require("../../utils/parseAwbUploadSheet");

const buildUploadMessage = (summary, categoryLabel) => {
  const {
    validUnique,
    inserted,
    duplicateSameCategory,
    duplicateOtherCategory,
    invalidSkipped,
  } = summary;

  if (inserted > 0 && duplicateSameCategory === 0 && duplicateOtherCategory === 0 && invalidSkipped === 0) {
    return `${inserted} AWBs successfully uploaded to ${categoryLabel}.`;
  }

  if (
    inserted === 0 &&
    validUnique > 0 &&
    duplicateSameCategory + duplicateOtherCategory === validUnique &&
    invalidSkipped === 0
  ) {
    if (duplicateOtherCategory > 0 && duplicateSameCategory === 0) {
      return `No new AWBs uploaded. All ${validUnique} AWBs already exist in another category.`;
    }
    return `No new AWBs uploaded. All ${validUnique} AWBs already exist.`;
  }

  const parts = [];
  if (inserted > 0) parts.push(`${inserted} inserted into ${categoryLabel}`);
  if (duplicateSameCategory > 0) {
    parts.push(`${duplicateSameCategory} duplicate(s) already in ${categoryLabel}`);
  }
  if (duplicateOtherCategory > 0) {
    parts.push(`${duplicateOtherCategory} already exist in another category`);
  }
  if (invalidSkipped > 0) parts.push(`${invalidSkipped} invalid skipped`);
  return parts.join(". ") + ".";
};

const uploadAwbSheet = async (req, res) => {
  try {
    const { courierId, category } = req.body;
    const allowedCategories = AWB_ACTIVE_CATEGORIES;

    if (!allowedCategories.includes(category)) {
      return res.status(400).json({
        success: false,
        message: "Invalid AWB category",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "File required",
      });
    }

    const categoryLabel = AWB_CATEGORY_LABELS[category] || category;
    const parsed = parseAwbUploadSheetBuffer(req.file.buffer);

    if (parsed.error) {
      return res.status(400).json({
        success: false,
        message: parsed.error,
      });
    }

    const awbNumbers = parsed.awbNumbers;
    const totalDetected = parsed.summary.validUnique + parsed.summary.duplicateInFileSkipped + parsed.summary.invalidSkipped;

    if (!awbNumbers.length) {
      return res.json({
        success: true,
        inserted: 0,
        message: `No valid AWB numbers found in file.${parsed.summary.invalidSkipped ? ` ${parsed.summary.invalidSkipped} invalid row(s) skipped.` : ""}`,
        summary: {
          totalDetected,
          validUnique: 0,
          inserted: 0,
          duplicateSameCategory: 0,
          duplicateOtherCategory: 0,
          invalidSkipped: parsed.summary.invalidSkipped,
          duplicateInFileSkipped: parsed.summary.duplicateInFileSkipped,
          category,
          categoryLabel,
        },
      });
    }

    const existingRows = await Awb.find({ awbNumber: { $in: awbNumbers } })
      .select("awbNumber category status")
      .lean();
    const existingByAwb = new Map(existingRows.map((row) => [row.awbNumber, row]));

    let inserted = 0;
    let duplicateSameCategory = 0;
    let duplicateOtherCategory = 0;
    const duplicateOtherExamples = [];

    for (const awbNumber of awbNumbers) {
      const existing = existingByAwb.get(awbNumber);
      if (existing) {
        if (existing.category === category) {
          duplicateSameCategory += 1;
        } else {
          duplicateOtherCategory += 1;
          if (duplicateOtherExamples.length < 10) {
            duplicateOtherExamples.push({
              awbNumber,
              existingCategory: existing.category,
              existingCategoryLabel:
                AWB_CATEGORY_LABELS[existing.category] || existing.category,
            });
          }
        }
        continue;
      }

      await Awb.create({
        courierId,
        category,
        awbNumber,
        status: "available",
      });
      inserted += 1;
      existingByAwb.set(awbNumber, { awbNumber, category });
    }

    const summary = {
      totalDetected:
        parsed.summary.validUnique +
        parsed.summary.duplicateInFileSkipped +
        parsed.summary.invalidSkipped,
      validUnique: parsed.summary.validUnique,
      inserted,
      duplicateSameCategory,
      duplicateOtherCategory,
      invalidSkipped: parsed.summary.invalidSkipped,
      duplicateInFileSkipped: parsed.summary.duplicateInFileSkipped,
      category,
      categoryLabel,
      duplicateOtherExamples,
    };

    const message = buildUploadMessage(summary, categoryLabel);

    return res.json({
      success: true,
      inserted,
      message,
      summary,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

module.exports = uploadAwbSheet;