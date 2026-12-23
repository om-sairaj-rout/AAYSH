/** Matches All Orders table shipment status pills. */
export const shippingStatusBadgeClass = (status) => {
  const currentStatus = status || "Pending";
  if (currentStatus === "Delivered") {
    return "bg-green-100 text-green-800 border-green-200";
  }
  if (["In Transit", "Shipped", "Out For Delivery"].includes(currentStatus)) {
    return "bg-blue-100 text-blue-800 border-blue-200";
  }
  if (currentStatus === "Booked") {
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }
  if (["Cancelled", "RTO", "Returned"].includes(currentStatus)) {
    return "bg-rose-100 text-rose-800 border-rose-200";
  }
  return "bg-orange-100 text-orange-800 border-orange-200";
};

const ShippingStatusBadge = ({ status, className = "" }) => {
  const label = status || "Pending";
  return (
    <span
      className={`inline-block font-bold text-xs px-3 py-1 rounded-full border whitespace-nowrap ${shippingStatusBadgeClass(label)} ${className}`}
    >
      {label}
    </span>
  );
};

export default ShippingStatusBadge;