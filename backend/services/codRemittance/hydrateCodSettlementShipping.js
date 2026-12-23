const Shipping = require("../../models/upload/shipping.model");
const CodSettlement = require("../../models/codSettlement.model");

const hydrateCodSettlementsWithLiveShipping = async (docs) => {
  if (!docs?.length) return docs;
  const shippingIds = [
    ...new Set(docs.map((d) => d.shippingId).filter(Boolean).map(String)),
  ];
  if (!shippingIds.length) return docs;

  const ships = await Shipping.find({ _id: { $in: shippingIds } })
    .select("shippingStatus deliveredAt")
    .lean();
  const shipMap = new Map(ships.map((s) => [String(s._id), s]));

  const updates = [];
  const hydrated = docs.map((doc) => {
    if (!doc.shippingId) return doc;
    const ship = shipMap.get(String(doc.shippingId));
    if (!ship) return doc;

    const shippingStatus = String(ship.shippingStatus || "").trim() || doc.shippingStatus;
    const deliveredAt =
      shippingStatus === "Delivered"
        ? ship.deliveredAt ?? doc.deliveredAt ?? null
        : ship.deliveredAt ?? null;

    if (
      shippingStatus !== doc.shippingStatus ||
      String(deliveredAt || "") !== String(doc.deliveredAt || "")
    ) {
      updates.push({
        updateOne: {
          filter: { _id: doc._id },
          update: {
            $set: {
              shippingStatus,
              deliveredAt,
            },
          },
        },
      });
    }
    return {
      ...doc,
      shippingStatus,
      deliveredAt,
    };
  });

  if (updates.length) {
    CodSettlement.bulkWrite(updates, { ordered: false }).catch(() => {});
  }

  return hydrated;
};

module.exports = { hydrateCodSettlementsWithLiveShipping };