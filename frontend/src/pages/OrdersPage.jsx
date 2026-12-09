import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Eye,
  FileText,
  ClipboardList,
  Tag,
  Paperclip,
  Ban,
  Upload,
  Download,
} from 'lucide-react';
import { getOrders, cancelOrder, cancelShipments, getOrderDocumentUrl, uploadOrderDocuments } from '../api/ordersAPI';
import { useConfirm } from '../components/ConfirmDialog';
import { getCompanySelector } from '../api/companyAPI';
import { getDashboardData } from '../api/dashboardAPI';
import { generateLabelAPI, generateInvoiceAPI, generateManifestAPI } from '../api/labelAPI';
import { getReversePickupDocumentByOrderId } from '../api/reversePickupAPI';
import { toast } from '../utils/toast';
import OrderTracker from '../components/OrderTracker';
import EditDelhiveryShipmentModal from '../components/EditDelhiveryShipmentModal';
import CancelDelhiveryShipmentModal from '../components/CancelDelhiveryShipmentModal';
import DelhiveryShipmentDocuments from '../components/DelhiveryShipmentDocuments';
import DelhiveryNdrActions from '../components/DelhiveryNdrActions';
import OrderDateRangePicker from '../components/OrderDateRangePicker';
import { isUnrestrictedAdmin } from '../utils/permissions';
import OrdersAnalyticsPanel from '../components/OrdersAnalyticsPanel';
import DocumentPreviewDialog from '../components/DocumentPreviewDialog';
import {
  formatDisplayDate,
} from '../utils/dateTime';
import { getOrderPartySections } from '../utils/reversePickupOrderDisplay';
import { useLatestRequestId } from '../utils/useLatestRequestId';
import useDocumentPreview from '../utils/useDocumentPreview';
import { canAccess, hasGlobalDataAccess } from '../utils/permissions';
import { resolveLatestRemarkForStatus } from '../utils/trackingRemark';

const CurrentStatusRemark = ({
  trackingHistory,
  shippingStatus,
  className = '',
  variant = 'table',
}) => {
  const remark = resolveLatestRemarkForStatus(
    trackingHistory,
    shippingStatus || 'Pending'
  );

  if (!remark) {
    return (
      <span
        className={`text-[10px] text-slate-300 font-medium tabular-nums ${className}`}
        aria-hidden="true"
      >
        —
      </span>
    );
  }

  const shared =
    'text-[10px] leading-snug text-slate-600 line-clamp-2 break-words';
  const tableClass = `${shared} mt-1.5 max-w-[11rem] rounded-md border border-slate-100 bg-slate-50/90 px-2 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]`;
  const modalClass = `${shared} mt-2 max-w-md rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5`;

  return (
    <p
      className={`${variant === 'modal' ? modalClass : tableClass} ${className}`}
      title={remark}
    >
      {variant === 'modal' && (
        <span className="block text-[9px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
          Latest reason
        </span>
      )}
      {remark}
    </p>
  );
};
import CreateOrderDialog from '../components/CreateOrderDialog';

const SEARCH_TYPES = {
  orderId: {
    label: 'Order ID',
    apiType: 'order_id',
    placeholder: 'Enter order ID',
    prefix: '#',
  },
  phone: {
    label: 'Phone',
    apiType: 'phone',
    placeholder: 'Mobile number (optional)',
  },
  customer: {
    label: 'Customer',
    apiType: 'customer',
    placeholder: 'Customer name',
  },
  awb: {
    label: 'AWB',
    apiType: 'awb',
    placeholder: 'AWB number',
  },
};

const buildOrderSearchParams = (searchType, searchQuery) => {
  const term = String(searchQuery || '').trim();
  if (!term) {
    return { search: undefined, searchType: undefined };
  }

  const config = SEARCH_TYPES[searchType] || SEARCH_TYPES.orderId;

  return {
    search: config.prefix ? `${config.prefix}${term.replace(/^#+/, '')}` : term,
    searchType: config.apiType,
  };
};

const isSearchActive = (searchType, searchQuery) =>
  Boolean(String(searchQuery || '').trim());

const NON_CANCELLABLE_STATUSES = [
  'Delivered',
  'Out For Delivery',
  'Returned',
  'RTO',
  'Cancelled',
];

const DOCUMENT_TYPE_OPTIONS = [
  { value: 'INVOICE', label: 'Invoice' },
  { value: 'EWAYBILL', label: 'E-Way Bill' },
  { value: 'DELIVERY_CHALLAN', label: 'Delivery Challan' },
  { value: 'OTHER', label: 'Other' },
];

const DOCUMENT_TYPE_LABELS = Object.fromEntries(
  DOCUMENT_TYPE_OPTIONS.map((option) => [option.value, option.label])
);

const canCancelShipment = (order) => {
  const status = order?.shipping?.shippingStatus || 'Pending';
  if (NON_CANCELLABLE_STATUSES.includes(status)) return false;

  const awb = order?.shipping?.awbNumber?.trim();
  if (awb) return true;

  return ['Pending', 'Booked'].includes(status);
};


/* ================= COPY BUTTON UI COMPONENT ================= */
const CopyButton = ({ text, label, e }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (evt) => {
    if (evt) evt.stopPropagation();
    if (!text || text === '-') {
      toast.error(`No ${label} available to copy`);
      return;
    }
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied!`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      onClick={handleCopy}
      type="button"
      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 rounded border border-slate-200 hover:border-indigo-200 transition-all duration-150 active:scale-95 shrink-0"
      title={`Copy ${label}`}
    >
      {copied ? (
        <>
          <svg className="w-3 h-3 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-emerald-600">Copied</span>
        </>
      ) : (
        <>
          <svg className="w-3 h-3 text-slate-400 group-hover:text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
          <span>Copy</span>
        </>
      )}
    </button>
  );
};

/* ================= ROW VIEW DROPDOWN (same as Shipment page) ================= */
const ViewDropdown = ({
  order,
  onViewLabel,
  onViewInvoice,
  onViewManifest,
  onViewReversePickupDoc,
  onViewCompanyDocument,
  onDownloadCompanyDocument,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const hasAwb = Boolean(order.shipping?.awbNumber?.trim());
  const showReversePickupDoc = Boolean(order.reversePickup?.documentDownloadable);
  const companyDocuments = order.companyDocuments || [];
  const hasAnyView =
    hasAwb || showReversePickupDoc || companyDocuments.length > 0;

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!hasAnyView) {
    return <span className="text-[11px] text-slate-300 font-medium">—</span>;
  }

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors focus:outline-none"
        title="View Documents"
      >
        <Eye className="w-3.5 h-3.5" />
        <span>View</span>
      </button>

      {isOpen && (
        <div className="origin-top-right absolute right-0 mt-1 w-52 rounded-xl shadow-lg bg-white ring-1 ring-black/5 divide-y divide-slate-100 z-50 animate-in fade-in zoom-in-95 duration-100">
          <div className="py-1">
            {hasAwb && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                    onViewLabel(order._id);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 flex items-center gap-2 transition-colors"
                >
                  <Tag className="w-3.5 h-3.5 text-indigo-500" />
                  <span>View Shipping Label</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                    onViewInvoice(order._id);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 flex items-center gap-2 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-500" />
                  <span>View Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                    onViewManifest(order._id);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-600 flex items-center gap-2 transition-colors"
                >
                  <ClipboardList className="w-3.5 h-3.5 text-teal-500" />
                  <span>View Manifest</span>
                </button>
              </>
            )}
            {showReversePickupDoc && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                  onViewReversePickupDoc(order);
                }}
                className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-700 flex items-center gap-2 transition-colors"
              >
                <Paperclip className="w-3.5 h-3.5 text-amber-600" />
                <span>View Reverse Pickup Doc</span>
              </button>
            )}
            {companyDocuments.length > 0 && (
              <>
                <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400 bg-slate-50">
                  Uploaded Documents
                </div>
                {companyDocuments.map((doc) => (
                  <div
                    key={`${order._id}-${doc.index}`}
                    className="px-3 py-2 hover:bg-slate-50"
                  >
                    <p className="text-[11px] font-semibold text-slate-700 truncate">
                      {DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate mb-1.5">
                      {doc.fileName || 'Document'}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsOpen(false);
                          onViewCompanyDocument?.(order, doc);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-indigo-600 bg-indigo-50 rounded-md hover:bg-indigo-100"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsOpen(false);
                          onDownloadCompanyDocument?.(order, doc);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ================= ORDER DETAILS & TRACKING MODAL ================= */
const OrderDetailsModal = ({
  isOpen,
  onClose,
  order,
  canWrite,
  onDocumentsUpdated,
  onViewDocument,
  onDownloadDocument,
  onOrderRefreshed,
  user,
}) => {
  const [pendingDocumentType, setPendingDocumentType] = useState('INVOICE');
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [editDelhiveryOpen, setEditDelhiveryOpen] = useState(false);
  const [cancelDelhiveryOpen, setCancelDelhiveryOpen] = useState(false);

  if (!isOpen || !order) return null;

  const awbNumber = order.shipping?.awbNumber;
  const isDelhiveryShipment =
    String(order.shipping?.courierName || '').trim() === 'Delhivery' &&
    Boolean(awbNumber) &&
    order.shipping?.delhiveryManifestStatus === 'success';
  const currentStatus = order.shipping?.shippingStatus || 'Pending';
  const trackingHistory = order.shipping?.trackingHistory || [];
  const parties = getOrderPartySections(order);
  const pickupParty = parties.pickup;
  const deliveryParty = parties.delivery;
  const documents = order.companyDocuments || [];
  const isDelhiveryAdmin = isUnrestrictedAdmin(user);
  const delhiveryWaybills = [
    ...new Set(
      [
        order.shipping?.delhiveryMasterAwb,
        order.shipping?.awbNumber,
        ...(order.shipping?.delhiveryChildAwbs || []),
      ]
        .map((w) => String(w || '').trim())
        .filter(Boolean)
    ),
  ];

  const handleDocumentSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file || !order?._id) return;

    try {
      setUploadingDocument(true);
      const res = await uploadOrderDocuments(order._id, file, pendingDocumentType);
      onDocumentsUpdated?.(order._id, res.documents || []);
      toast.success('Document uploaded');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setUploadingDocument(false);
    }
  };

  return (
    <div className="modal-overlay overflow-y-auto bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div>
            <div className="flex items-center gap-3">
              <h3 className="text-lg font-bold text-slate-800">
                Order #{order.externalOrderId || "undefined"}
              </h3>
              <span className={`px-2.5 py-0.5 text-xs font-bold rounded-full border ${
                currentStatus === 'Delivered' ? 'bg-green-100 text-green-800 border-green-200' :
                ['In Transit', 'Shipped', 'Out For Delivery'].includes(currentStatus) ? 'bg-blue-100 text-blue-800 border-blue-200' :
                currentStatus === 'Booked' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                ['Cancelled', 'RTO', 'Returned'].includes(currentStatus) ? 'bg-rose-100 text-rose-800 border-rose-200' :
                'bg-orange-100 text-orange-800 border-orange-200'
              }`}>
                {currentStatus}
              </span>
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                {order.paymentMethod || 'COD'}
              </span>
            </div>
            <CurrentStatusRemark
              trackingHistory={trackingHistory}
              shippingStatus={currentStatus}
              variant="modal"
            />
            <p className="text-xs text-slate-500 mt-0.5">
              Order Date: {formatDisplayDate(order.orderDate)} | Pickup Date:{" "}
              {formatDisplayDate(order.shipping?.pickupDate)}
              {" | "}
              {currentStatus === "Delivered"
                ? `Delivered: ${formatDisplayDate(order.deliveryDate || order.shipping?.deliveredAt) || "—"}`
                : `Est. Delivery: ${formatDisplayDate(order.expectedDeliveryDate) || "Pending"}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canWrite && isDelhiveryShipment && (
              <>
                <button
                  type="button"
                  onClick={() => setEditDelhiveryOpen(true)}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-cyan-600 text-white hover:bg-cyan-700"
                >
                  Edit shipment
                </button>
                <button
                  type="button"
                  onClick={() => setCancelDelhiveryOpen(true)}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                >
                  Cancel Delhivery Shipment
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          <OrderTracker 
            awbNumber={awbNumber}
            currentStatus={currentStatus}
            trackingHistory={trackingHistory}
            courierName={order.shipping?.courierName}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-emerald-100 bg-emerald-50/40 p-4 rounded-xl space-y-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  {pickupParty.title}
                </h4>
                {pickupParty.subtitle && (
                  <p className="text-[11px] text-emerald-600/80">{pickupParty.subtitle}</p>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-800">{pickupParty.name}</p>
              {pickupParty.location && (
                <p className="text-xs text-slate-600">
                  Pickup Location: {pickupParty.location}
                </p>
              )}
              {pickupParty.address && (
                <p className="text-xs text-slate-600">{pickupParty.address}</p>
              )}
              {(pickupParty.city || pickupParty.state || pickupParty.pincode) && (
                <p className="text-xs text-slate-600">
                  {[pickupParty.city, pickupParty.state].filter(Boolean).join(", ")}
                  {pickupParty.pincode ? ` - ${pickupParty.pincode}` : ""}
                </p>
              )}
              <p className="text-xs font-medium text-slate-700">
                📞 {pickupParty.phone || 'N/A'}
              </p>
              {pickupParty.email && (
                <p className="text-xs font-medium text-slate-700">✉️ {pickupParty.email}</p>
              )}
            </div>

            <div className="border border-blue-100 bg-blue-50/40 p-4 rounded-xl space-y-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  {deliveryParty.title}
                </h4>
                {deliveryParty.subtitle && (
                  <p className="text-[11px] text-blue-600/80">{deliveryParty.subtitle}</p>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-800">{deliveryParty.name}</p>
              {deliveryParty.address && (
                <p className="text-xs text-slate-600">{deliveryParty.address}</p>
              )}
              {(deliveryParty.city || deliveryParty.state || deliveryParty.pincode) && (
                <p className="text-xs text-slate-600">
                  {[deliveryParty.city, deliveryParty.state].filter(Boolean).join(", ")}
                  {deliveryParty.pincode ? ` - ${deliveryParty.pincode}` : ""}
                </p>
              )}
              <div className="text-xs font-medium text-slate-700 mt-1 space-y-0.5">
                <p>📞 {deliveryParty.phone || 'N/A'}</p>
                {deliveryParty.email && <p>✉️ {deliveryParty.email}</p>}
              </div>
            </div>
          </div>

          <div className="border border-slate-100 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-100 flex justify-between items-center">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Order Items</h4>
              <span className="text-xs font-semibold text-slate-500">
                Boxes: {order.noOfBoxes || 1} | Items: {(order.orderItems || []).reduce((sum, item) => sum + (Number(item.units) || 0), 0) || 1}
              </span>
            </div>
            
            {order.orderItems && order.orderItems.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {order.orderItems.map((item, idx) => (
                  <div key={idx} className="p-3 text-xs flex flex-wrap justify-between items-center gap-2">
                    <div>
                      <p className="font-semibold text-slate-800">{item.name || `Item #${idx + 1}`}</p>
                      <p className="text-[11px] text-slate-400">
                        {item.sku ? `SKU: ${item.sku}` : ''} {item.hsn ? `| HSN: ${item.hsn}` : ''}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-bold text-slate-700">₹{item.sellingPrice || 0} x {item.units || 1}</p>
                      {(item.discount > 0 || item.tax > 0) && (
                        <p className="text-[10px] text-slate-400">
                          Disc: ₹{item.discount} | Tax: {item.tax}%
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 text-xs text-slate-400 italic">No itemized details recorded.</div>
            )}

            <div className="border-t border-slate-100 bg-slate-50/50 p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Invoice No</span>
                <span className="font-mono font-bold text-slate-900 break-all">
                  {order.invoiceNo || "—"}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Invoice Value</span>
                <span className="font-mono font-bold text-slate-900">₹{order.invoiceValue || 0}</span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Subtotal</span>
                <span className="font-mono font-bold text-slate-700">₹{order.subTotal || 0}</span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Shipping Charges</span>
                <span className="font-mono font-bold text-slate-700">₹{order.shippingCharges || 0}</span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Package Weight & Boxes</span>
                <span className="font-mono font-bold text-slate-700">
                  {order.chargeableWeight || order.weight ? `${order.chargeableWeight || order.weight} kg` : 'N/A'}
                  {order.length ? ` (${order.length}x${order.breadth}x${order.height} cm)` : ''}
                  {` · ${order.noOfBoxes || 1} box(es)`}
                </span>
              </div>
            </div>
          </div>

          {order.comment && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs text-slate-600">
              <strong className="text-slate-700 block mb-0.5">Comments / Notes:</strong>
              {order.comment}
            </div>
          )}

          <div className="border border-slate-100 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Order Documents
              </h4>
              {canWrite && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={pendingDocumentType}
                    onChange={(e) => setPendingDocumentType(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    {DOCUMENT_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 cursor-pointer hover:bg-indigo-100">
                    <Upload size={14} />
                    {uploadingDocument ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploadingDocument}
                      onChange={handleDocumentSelect}
                    />
                  </label>
                </div>
              )}
            </div>

            {documents.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {documents.map((doc) => (
                  <div
                    key={`${order._id}-${doc.index}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 truncate">
                        {doc.fileName || 'Document'}
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        {DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}
                        {doc.uploadedAt
                          ? ` · ${formatDisplayDate(doc.uploadedAt)}`
                          : ''}
                      </p>
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewDocument?.(order, doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Eye size={14} />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadDocument?.(order, doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Download size={14} />
                        Download
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-4 py-5 text-xs text-slate-400 italic">
                No documents uploaded yet.
                {canWrite ? ' Use Upload to attach Invoice, E-Way Bill, or other files.' : ''}
              </div>
            )}
          </div>

          {isDelhiveryShipment && (
            <DelhiveryShipmentDocuments orderId={order._id} enabled={isDelhiveryShipment} />
          )}

          {isDelhiveryShipment && isDelhiveryAdmin && (
            <DelhiveryNdrActions
              orderId={order._id}
              enabled={isDelhiveryShipment && isDelhiveryAdmin}
              waybillOptions={delhiveryWaybills}
            />
          )}

        </div>

        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
      <EditDelhiveryShipmentModal
        isOpen={editDelhiveryOpen}
        onClose={() => setEditDelhiveryOpen(false)}
        order={order}
        onSuccess={() => onOrderRefreshed?.(order._id)}
      />
      <CancelDelhiveryShipmentModal
        isOpen={cancelDelhiveryOpen}
        onClose={() => setCancelDelhiveryOpen(false)}
        order={order}
        onSuccess={() => onOrderRefreshed?.(order._id)}
      />
    </div>
  );
};

/* ================= MAIN ORDERS PAGE COMPONENT ================= */
const OrdersPage = () => {
  const { user } = useSelector((state) => state.auth);
  const hasGlobalAccess = hasGlobalDataAccess(user);
  const canWrite = canAccess(user, "allOrders", "write");
  const [activeSegment, setActiveSegment] = useState('All Orders');
  const [counts, setCounts] = useState({});
  const [allOrders, setAllOrders] = useState([]);
  const [selectedOrders, setSelectedOrders] = useState([]);

  // Search & Order Date Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState('orderId');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [selectedCompany, setSelectedCompany] = useState('ALL');
  const [companiesList, setCompaniesList] = useState([]);
  const [analyticsYear, setAnalyticsYear] = useState(String(new Date().getFullYear()));
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [salesAnalytics, setSalesAnalytics] = useState(null);
  const [shipmentAnalytics, setShipmentAnalytics] = useState(null);

  const navigate = useNavigate();

  // Modal State for Order Details & Tracking
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isCreateOrderOpen, setIsCreateOrderOpen] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [ordersPerPage, setOrdersPerPage] = useState(20);
  const [pagination, setPagination] = useState({
    total: 0,
    total_pages: 1,
  });
  const { startRequest, isLatestRequest } = useLatestRequestId();
  const { preview, openPreviewWithLoader, closePreview } = useDocumentPreview();
  const { confirm } = useConfirm();

  useEffect(() => {
    if (!hasGlobalAccess) return;

    getCompanySelector()
      .then((res) => {
        if (res.success && Array.isArray(res.companies)) {
          setCompaniesList(res.companies);
        }
      })
      .catch(() => {});
  }, [hasGlobalAccess]);

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        setAnalyticsLoading(true);
        const data = await getDashboardData({
          year: analyticsYear,
          companyId: hasGlobalAccess ? selectedCompany : undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          analyticsOnly: true,
        });
        setSalesAnalytics(data.salesAnalytics || null);
        setShipmentAnalytics(data.shipmentAnalytics || null);
      } catch (error) {
        console.error(error);
      } finally {
        setAnalyticsLoading(false);
      }
    };

    loadAnalytics();
  }, [hasGlobalAccess, selectedCompany, analyticsYear, fromDate, toDate]);

  const fetchOrders = useCallback(async () => {
    const requestId = startRequest();
    const isTodayShipmentsTab = activeSegment === "Today's Shipments";

    try {
      const searchParams = buildOrderSearchParams(searchType, searchQuery);

      const res = await getOrders({
        status:
          !isTodayShipmentsTab && activeSegment !== "All Orders"
            ? activeSegment
            : undefined,
        forShipments: isTodayShipmentsTab ? true : undefined,
        bookedTab: isTodayShipmentsTab ? "today" : undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        search: searchParams.search,
        searchType: searchParams.searchType,
        companyId: hasGlobalAccess ? selectedCompany : undefined,
        paymentMethod:
          paymentFilter !== 'all' ? paymentFilter : undefined,
        page: currentPage,
        perPage: ordersPerPage,
      });

      if (!isLatestRequest(requestId)) return;

      if (res.success) {
        setAllOrders(res.orders || []);
        setCounts(res.counts || {});
        setPagination(res.meta?.pagination || { total: 0, total_pages: 1 });
      }
    } catch (err) {
      if (!isLatestRequest(requestId)) return;
      console.error(err);
    }
  }, [
    activeSegment,
    fromDate,
    toDate,
    searchQuery,
    searchType,
    selectedCompany,
    hasGlobalAccess,
    currentPage,
    ordersPerPage,
    paymentFilter,
    startRequest,
    isLatestRequest,
  ]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    setSelectedOrders([]);
    setCurrentPage(1);
  }, [activeSegment, searchQuery, searchType, fromDate, toDate, selectedCompany, paymentFilter]);

  // Compute Phone Number Frequencies across ALL loaded orders to identify repeat customers
  const phoneCounts = useMemo(() => {
    const map = new Map();
    allOrders.forEach((o) => {
      const p = (o.billingPhone || o.contactNo || '').trim();
      if (p && p !== '-') {
        map.set(p, (map.get(p) || 0) + 1);
      }
    });
    return map;
  }, [allOrders]);

  const getTabCount = (tabName) => counts[tabName] || 0;

  const currentOrders = allOrders;
  const totalPages = pagination.total_pages || 1;
  const totalOrders = pagination.total || 0;
  const indexOfFirstOrder = totalOrders === 0 ? 0 : (currentPage - 1) * ordersPerPage + 1;
  const indexOfLastOrder = Math.min(currentPage * ordersPerPage, totalOrders);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const ids = currentOrders.map(o => o._id);
      setSelectedOrders(prev => Array.from(new Set([...prev, ...ids])));
    } else {
      const ids = new Set(currentOrders.map(o => o._id));
      setSelectedOrders(prev => prev.filter(id => !ids.has(id)));
    }
  };

  const handleSelectRow = (id) => {
    if (selectedOrders.includes(id)) {
      setSelectedOrders(selectedOrders.filter(item => item !== id));
    } else {
      setSelectedOrders([...selectedOrders, id]);
    }
  };

  const handleSingleShipClick = (order) => {
    navigate('/select-courier', { state: { orders: [order] } });
  };

  const handleViewLabel = (orderId) => {
    openPreviewWithLoader(
      async () => {
        const blob = await generateLabelAPI({ orderIds: [orderId] });
        const url = window.URL.createObjectURL(
          new Blob([blob], { type: 'application/pdf' })
        );
        return { url, fileName: `shipping-label-${orderId}.pdf` };
      },
      { title: 'Shipping Label', fileName: `shipping-label-${orderId}.pdf` }
    );
  };

  const handleViewInvoice = (orderId) => {
    openPreviewWithLoader(
      async () => {
        const blob = await generateInvoiceAPI({ orderIds: [orderId] });
        const url = window.URL.createObjectURL(
          new Blob([blob], { type: 'application/pdf' })
        );
        return { url, fileName: `tax-invoice-${orderId}.pdf` };
      },
      { title: 'Tax Invoice', fileName: `tax-invoice-${orderId}.pdf` }
    );
  };

  const handleViewManifest = (orderId) => {
    openPreviewWithLoader(
      async () => {
        const blob = await generateManifestAPI({ orderIds: [orderId] });
        const url = window.URL.createObjectURL(
          new Blob([blob], { type: 'application/pdf' })
        );
        return { url, fileName: `dispatch-manifest-${orderId}.pdf` };
      },
      { title: 'Dispatch Manifest', fileName: `dispatch-manifest-${orderId}.pdf` }
    );
  };

  const handleViewReversePickupDoc = (order) => {
    openPreviewWithLoader(
      () => getReversePickupDocumentByOrderId(order._id),
      {
        title: `${order.externalOrderId || order._id} — Reverse Pickup Document`,
        fileName:
          order.reversePickup?.documentName || 'reverse-pickup-document.pdf',
      }
    );
  };

  const handleViewCompanyDocument = (order, doc) => {
    openPreviewWithLoader(
      () => getOrderDocumentUrl(order._id, doc.index),
      {
        title: `${order.externalOrderId || order._id} — ${DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}`,
        fileName: doc.fileName || 'order-document',
      }
    );
  };

  const handleDownloadCompanyDocument = async (order, doc) => {
    try {
      const { url } = await getOrderDocumentUrl(order._id, doc.index);
      if (!url) {
        toast.error('Download URL not available');
        return;
      }

      const link = document.createElement('a');
      link.href = url;
      link.download = doc.fileName || 'order-document';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      toast.error(error.message || 'Failed to download document');
    }
  };

  const handleOrderDocumentsUpdated = (orderId, documents) => {
    setSelectedOrderDetails((prev) =>
      prev?._id === orderId ? { ...prev, companyDocuments: documents } : prev
    );
    setAllOrders((prev) =>
      prev.map((item) =>
        item._id === orderId ? { ...item, companyDocuments: documents } : item
      )
    );
  };

  const handleCancelShipment = async (order) => {
    if (!canCancelShipment(order)) {
      toast.error('This shipment cannot be cancelled');
      return;
    }

    const label = order.externalOrderId || order._id;
    const confirmed = await confirm({
      title: "Cancel shipment",
      message: `Cancel shipment for order #${label}? This cannot be undone.`,
      confirmLabel: "Cancel shipment",
      cancelLabel: "Keep shipment",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      const awb = order.shipping?.awbNumber?.trim();
      if (awb) {
        await cancelShipments([awb]);
      } else {
        await cancelOrder([order.externalOrderId]);
      }
      toast.success(`Order #${label} cancelled`);
      fetchOrders();
    } catch (error) {
      toast.error(error.message || 'Failed to cancel shipment');
    }
  };

  const handleBulkShipClick = () => {
    const pendingSelected = allOrders.filter(
      (o) =>
        selectedOrders.includes(o._id) &&
        (o.shipping?.shippingStatus || "Pending") === "Pending"
    );

    if (!pendingSelected.length) {
      toast.error("Bulk Ship is only available for Pending orders");
      return;
    }

    navigate("/select-courier", { state: { orders: pendingSelected } });
  };

  const downloadPdf = (blob, filename) => {
    const url = window.URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const getSelectedOrderRows = () =>
    allOrders.filter((order) => selectedOrders.includes(order._id));

  const selectedOrdersWithAwb = () =>
    getSelectedOrderRows().filter((order) => order.shipping?.awbNumber?.trim());

  const selectedPendingOrders = () =>
    getSelectedOrderRows().filter(
      (order) => (order.shipping?.shippingStatus || "Pending") === "Pending"
    );

  const selectedCancellableOrders = () =>
    getSelectedOrderRows().filter((order) => canCancelShipment(order));

  const handleBulkPrintLabels = async () => {
    const orderIds = selectedOrdersWithAwb().map((order) => order._id);
    if (!orderIds.length) {
      toast.error("Select orders with AWB numbers for bulk labels");
      return;
    }
    try {
      const blob = await generateLabelAPI({ orderIds });
      downloadPdf(blob, "bulk-labels.pdf");
    } catch {
      toast.error("Bulk label generation failed");
    }
  };

  const handleBulkPrintInvoices = async () => {
    const orderIds = selectedOrdersWithAwb().map((order) => order._id);
    if (!orderIds.length) {
      toast.error("Select orders with AWB numbers for bulk invoices");
      return;
    }
    try {
      const blob = await generateInvoiceAPI({ orderIds });
      downloadPdf(blob, "bulk-invoices.pdf");
    } catch {
      toast.error("Bulk invoice generation failed");
    }
  };

  const handleBulkPrintManifest = async () => {
    const orderIds = selectedOrdersWithAwb().map((order) => order._id);
    if (!orderIds.length) {
      toast.error("Select orders with AWB numbers for bulk manifest");
      return;
    }
    try {
      const blob = await generateManifestAPI({ orderIds });
      downloadPdf(blob, "bulk-manifest.pdf");
    } catch {
      toast.error("Bulk manifest generation failed");
    }
  };

  const handleBulkDocuments = async () => {
    const rows = getSelectedOrderRows().filter(
      (order) => (order.companyDocuments || []).length > 0
    );

    if (!rows.length) {
      toast.error("No company documents found on selected orders");
      return;
    }

    try {
      for (const order of rows) {
        for (const doc of order.companyDocuments) {
          const data = await getOrderDocumentUrl(order._id, doc.index);
          const link = document.createElement("a");
          link.href = data.url;
          link.download = doc.fileName || "order-document";
          link.target = "_blank";
          document.body.appendChild(link);
          link.click();
          link.remove();
        }
      }
      toast.success("Downloading selected documents");
    } catch (error) {
      toast.error(error.message || "Bulk document download failed");
    }
  };

  const handleBulkCancelShipments = async () => {
    const cancellable = selectedCancellableOrders();

    if (!cancellable.length) {
      toast.error("No cancellable orders selected");
      return;
    }

    const confirmed = await confirm({
      title: "Cancel selected orders",
      message: `Cancel ${cancellable.length} selected order(s)? This cannot be undone.`,
      confirmLabel: "Cancel orders",
      cancelLabel: "Keep orders",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      const withAwb = cancellable
        .map((order) => order.shipping?.awbNumber?.trim())
        .filter(Boolean);
      const withoutAwb = cancellable
        .filter((order) => !order.shipping?.awbNumber?.trim())
        .map((order) => order.externalOrderId)
        .filter(Boolean);

      if (withAwb.length) {
        await cancelShipments(withAwb);
      }
      if (withoutAwb.length) {
        await cancelOrder(withoutAwb);
      }

      toast.success(`Cancelled ${cancellable.length} order(s)`);
      setSelectedOrders([]);
      fetchOrders();
    } catch (error) {
      toast.error(error.message || "Bulk cancel failed");
    }
  };

  const isTodayShipmentsTab = activeSegment === "Today's Shipments";
  const canBulkShip =
    selectedPendingOrders().length > 0 &&
    selectedPendingOrders().length === selectedOrders.length;

  const handleRowClick = (order) => {
    setSelectedOrderDetails(order);
    setIsDetailsModalOpen(true);
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSearchType('orderId');
    setFromDate('');
    setToDate('');
    setPaymentFilter('all');
    setSelectedCompany('ALL');
  };

  const handleSearchTypeChange = (nextType) => {
    setSearchType(nextType);
    setSearchQuery((prev) => prev.replace(/^#+/, '').trim());
    setCurrentPage(1);
  };

  const activeSearchConfig = SEARCH_TYPES[searchType] || SEARCH_TYPES.orderId;

  const analyticsScopeLabel = useMemo(() => {
    if (hasGlobalAccess) {
      if (selectedCompany === 'ALL') {
        return 'All companies';
      }
      const company = companiesList.find((item) => item.companyID === selectedCompany);
      return company
        ? `${company.companyName} (${company.companyID})`
        : selectedCompany;
    }
    return user?.companyName
      ? `${user.companyName}${user.companyID ? ` (${user.companyID})` : ''}`
      : 'Your company';
  }, [hasGlobalAccess, selectedCompany, companiesList, user]);

  const headers = [
    'Order ID & Info',
    'Order Items',
    'Customer Details',
    'AWB No.',
    'Status',
    'Actions',
  ];

  return (
    <div className="w-full min-h-full max-w-full overflow-x-hidden bg-[#F8FAFC] p-2 sm:p-4 font-sans text-[#1E293B]">
      <div className="max-w-400 w-full mx-auto space-y-4">

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#1B2B4B]">All Orders</h1>
            <p className="text-sm text-slate-500 mt-1">
              Search, track, and manage your company orders.
            </p>
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={() => setIsCreateOrderOpen(true)}
              className="inline-flex items-center justify-center gap-2 self-start sm:self-auto rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-sm font-bold shadow-sm transition-colors"
            >
              <Plus size={16} />
              Create Order
            </button>
          )}
        </div>

        <OrdersAnalyticsPanel
          loading={analyticsLoading}
          salesAnalytics={salesAnalytics}
          shipmentAnalytics={shipmentAnalytics}
          scopeLabel={`${analyticsScopeLabel} · FY ${analyticsYear}${
            fromDate || toDate ? ' · filtered by order date' : ''
          }`}
          analyticsYear={analyticsYear}
          onYearChange={setAnalyticsYear}
        />

        {/* ================= SEGMENT TABS & BULK ACTIONS BAR ================= */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-100 bg-white p-3 rounded-xl shadow-sm">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 max-w-full">
            {['All Orders', 'Pending', 'Booked','In Transit','Delivered','RTO','Cancelled', "Today's Shipments"].map((tabName) => {
              const isActive = activeSegment === tabName;
              return (
                <button
                  key={tabName}
                  onClick={() => {
                    setActiveSegment(tabName);
                    setCurrentPage(1);
                    setSelectedOrders([]);
                  }}
                  className={`shrink-0 px-4 py-2 text-sm font-semibold rounded-lg border transition-all flex items-center gap-2 whitespace-nowrap ${
                    isActive
                      ? 'bg-[#1E293B] border-[#1E293B] text-white shadow-sm'
                      : 'bg-white border-gray-200 text-slate-600 hover:bg-gray-50'
                  }`}
                >
                  <span>{tabName}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {getTabCount(tabName)}
                  </span>
                </button>
              );
            })}
          </div>

          {canWrite && selectedOrders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {!isTodayShipmentsTab && (
                <button
                  onClick={handleBulkShipClick}
                  disabled={!canBulkShip}
                  className="bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold tracking-wide px-3.5 py-2 rounded-lg transition-colors shadow-sm"
                >
                  Bulk Ship ({selectedPendingOrders().length || selectedOrders.length})
                </button>
              )}
              <button
                onClick={handleBulkPrintLabels}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-sm"
              >
                Bulk Labels
              </button>
              <button
                onClick={handleBulkPrintInvoices}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-sm"
              >
                Bulk Invoices
              </button>
              <button
                onClick={handleBulkPrintManifest}
                className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-sm"
              >
                Bulk Manifest
              </button>
              <button
                onClick={handleBulkDocuments}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-sm"
              >
                Bulk Documents
              </button>
              <button
                onClick={handleBulkCancelShipments}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-sm"
              >
                Bulk Cancel
              </button>
            </div>
          )}
        </div>

        {/* ================= SEARCH & ORDER DATE FILTER BAR ================= */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-white p-3.5 rounded-xl shadow-sm border border-gray-100">
          
          {/* Search Input */}
          <div className="relative flex-1 min-w-[300px]">
            <div className="flex items-stretch w-full rounded-lg border border-slate-200 bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all overflow-hidden">
              <select
                value={searchType}
                onChange={(e) => handleSearchTypeChange(e.target.value)}
                className="shrink-0 max-w-[118px] pl-3 pr-7 py-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 bg-slate-100/90 border-r border-slate-200 outline-none cursor-pointer appearance-none"
                aria-label="Search type"
              >
                {Object.entries(SEARCH_TYPES).map(([key, config]) => (
                  <option key={key} value={key}>
                    {config.label}
                  </option>
                ))}
              </select>

              <div className="relative flex flex-1 items-center min-w-0">
                {activeSearchConfig.prefix && (
                  <span className="pl-3 text-sm font-bold text-indigo-500 select-none">
                    {activeSearchConfig.prefix}
                  </span>
                )}
                <input
                  type="text"
                  placeholder={activeSearchConfig.placeholder}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value.replace(/^#+/, ''));
                    setCurrentPage(1);
                  }}
                  className={`flex-1 min-w-0 text-xs font-medium bg-transparent py-2.5 pr-8 text-slate-700 outline-none ${
                    activeSearchConfig.prefix ? 'pl-1' : 'pl-3'
                  }`}
                />
                {isSearchActive(searchType, searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 text-xs font-bold"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Order Date Range Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {hasGlobalAccess && (
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 min-w-[200px]">
                <span className="text-xs font-bold text-slate-500 whitespace-nowrap">Company:</span>
                <select
                  value={selectedCompany}
                  onChange={(e) => {
                    setSelectedCompany(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer w-full max-w-[240px]"
                  aria-label="Filter by company"
                >
                  <option value="ALL">All Companies</option>
                  {companiesList.map((company) => (
                    <option key={company.companyID} value={company.companyID}>
                      {company.companyName} ({company.companyID})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <OrderDateRangePicker
              fromDate={fromDate}
              toDate={toDate}
              onChange={({ from, to }) => {
                setFromDate(from || "");
                setToDate(to || "");
                setCurrentPage(1);
              }}
            />

            <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
              <span className="text-xs font-bold text-slate-500 whitespace-nowrap">Payment:</span>
              <select
                value={paymentFilter}
                onChange={(e) => {
                  setPaymentFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
                aria-label="Filter by payment type"
              >
                <option value="all">All</option>
                <option value="COD">COD</option>
                <option value="Prepaid">Prepaid</option>
              </select>
            </div>

            {(isSearchActive(searchType, searchQuery) || fromDate || toDate || paymentFilter !== 'all' || (hasGlobalAccess && selectedCompany !== 'ALL')) && (
              <button
                onClick={clearFilters}
                className="text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-lg transition-colors"
              >
                Clear Filters
              </button>
            )}
          </div>

        </div>

        {/* ================= DATA TABLE CONTAINER ================= */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 responsive-table-wrap">
          <table className="w-full text-left border-collapse table-auto">
            <thead>
              <tr className="border-b border-gray-100 bg-[#FAFAFA]">
                {canWrite && (
                  <th className="p-4 sm:p-5 w-12 text-center">
                    <input
                      type="checkbox"
                      onChange={handleSelectAll}
                      checked={currentOrders.length > 0 && currentOrders.every(order => selectedOrders.includes(order._id))}
                      className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                )}
                {headers.map((header) => (
                  <th key={header} className="p-4 sm:p-5 text-xs font-bold tracking-wider text-slate-600 uppercase whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      {header}
                      {!header.includes('Status') && <span className="text-xs text-gray-300 select-none">⇅</span>}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100/80 text-sm font-medium text-slate-700">
              {currentOrders.map((order) => {
                const isChecked = selectedOrders.includes(order._id);
                
                const externalId = order.externalOrderId || order._id;
                const orderDateFormatted = formatDisplayDate(order.orderDate);
                
                // Pickup Date Resolution
                const rawPickupDate = order.shipping?.pickupDate;
                const pickupDateFormatted = formatDisplayDate(rawPickupDate);

                const fullName = `${order.consigneeName || ''} ${order.consigneeLastName || ''}`.trim() || '-';
                const email = order.consigneeEmail || '';
                const phone = (order.billingPhone || order.contactNo || '').trim();
                const fullAddress = `${order.address || ''} ${order.address2 ? `, ${order.address2}` : ''}`.trim();
                const destination = `${order.destinationCity || ''}${order.destinationState ? `, ${order.destinationState}` : ''} ${order.destinationPincode ? `- ${order.destinationPincode}` : ''}`.trim();
                const awbNo = order.shipping?.awbNumber || '';
                const pkgWeight =
                  order.shipping?.totalWeight ||
                  order.chargeableWeight ||
                  order.weight ||
                  '-';

                // Identify Repeat Customer based on Phone Frequency (> 1 occurrence across all orders)
                const isRepeatCustomer = phone && phone !== '-' && (phoneCounts.get(phone) || 0) > 1;

                return (
                  <tr 
                    key={order._id} 
                    onClick={() => handleRowClick(order)}
                    className={`hover:bg-slate-50/90 transition-colors cursor-pointer ${isChecked ? 'bg-indigo-50/30' : ''}`}
                  >
                    {canWrite && (
                      <td className="p-4 sm:p-5 text-center align-top" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleSelectRow(order._id)}
                          className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer mt-1"
                        />
                      </td>
                    )}

                    {/* SECTION 1: ORDER ID & INFO */}
                    <td className="p-4 sm:p-5 align-top min-w-[220px]">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-base text-slate-900 tracking-tight">#{externalId}</span>
                          <CopyButton text={externalId} label="Order ID" />
                        </div>
                        <div className="text-xs text-slate-600 space-y-1">
                          <p className="flex items-center gap-1">
                            <span className="text-slate-400">📅 Order Date:</span> 
                            <span className="font-semibold text-slate-700">{orderDateFormatted}</span>
                          </p>
                          <p className="flex items-center gap-1">
                            <span className="text-slate-400">📦 Pickup Date:</span> 
                            <span className="font-semibold text-indigo-600">{pickupDateFormatted}</span>
                          </p>
                          <p className="flex items-center gap-1.5 pt-0.5">
                            <span className="text-slate-400">💳 Payment:</span> 
                            <span className={`font-bold px-2 py-0.5 rounded text-[11px] border ${
                              (order.paymentMethod || 'COD').toUpperCase() === 'COD' 
                                ? 'bg-amber-50 text-amber-800 border-amber-200' 
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}>{order.paymentMethod || 'COD'}</span>
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* SECTION 2: ORDER ITEMS & WEIGHT */}
                    <td className="p-4 sm:p-5 align-top min-w-[240px]">
                      <div className="space-y-2">
                        {order.orderItems && order.orderItems.length > 0 ? (
                          <div className="space-y-1.5">
                            {order.orderItems.map((item, idx) => (
                              <div key={idx} className="bg-slate-50/90 p-2 rounded-lg border border-slate-200/60">
                                <p className="font-semibold text-slate-800 text-xs line-clamp-1">{item.name}</p>
                                {item.sku && <p className="text-[11px] text-slate-500 mt-0.5 font-mono">SKU: {item.sku}</p>}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-slate-400 italic text-xs">No item breakdown</p>
                        )}
                        <div className="text-xs font-semibold text-slate-700 pt-1 flex items-center justify-between border-t border-slate-100">
                          <span className="text-slate-500">Boxes:</span>
                          <span className="font-mono font-bold text-slate-700 text-xs">{order.noOfBoxes || 1}</span>
                        </div>
                        <div className="text-xs font-semibold text-slate-700 pt-1 flex items-center justify-between border-t border-slate-100">
                          <span className="text-slate-500">Weight:</span>
                          <span className="font-mono font-bold text-indigo-600 text-xs">{pkgWeight !== '-' ? `${pkgWeight} kg` : '-'}</span>
                        </div>
                      </div>
                    </td>

                    {/* SECTION 3: CUSTOMER DETAILS & ENHANCED REPEAT TAG */}
                    <td className="p-4 sm:p-5 align-top min-w-[280px]">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-slate-900 text-sm">{fullName}</p>

                          {/* ATTRACTIVE REPEAT CUSTOMER BADGE */}
                          {isRepeatCustomer && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-violet-600 rounded-full shadow-xs border border-purple-300/40 animate-pulse">
                              <span>✨ Repeat Customer</span>
                            </span>
                          )}
                        </div>

                        {email && (
                          <div className="flex items-center gap-2 text-xs text-slate-600">
                            <span className="truncate max-w-[180px]" title={email}>✉️ {email}</span>
                            <CopyButton text={email} label="Email" />
                          </div>
                        )}
                        
                        {phone && (
                          <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
                            <span>📞 {phone}</span>
                            <CopyButton text={phone} label="Phone Number" />
                          </div>
                        )}

                        <div className="text-xs text-slate-600 max-w-xs pt-1">
                          <div className="flex items-start gap-1.5 bg-slate-50/70 p-2 rounded-lg border border-slate-100">
                            <span className="line-clamp-2 text-xs leading-relaxed" title={`${fullAddress} ${destination}`}>
                              📍 {fullAddress || "-"} {destination}
                            </span>
                            <CopyButton text={`${fullAddress} ${destination}`} label="Address" />
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* SECTION 4: AWB NUMBER */}
                    <td className="p-4 sm:p-5 align-top font-mono text-sm whitespace-nowrap">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 font-bold text-indigo-900">
                          <span className="text-sm tracking-wide">{awbNo || "-"}</span>
                          {awbNo && <CopyButton text={awbNo} label="AWB Number" />}
                        </div>
                        {order.shipping?.courierName && (
                          <p className="text-xs font-sans font-bold text-slate-500 uppercase tracking-wide">
                            {order.shipping.courierName}
                          </p>
                        )}
                      </div>
                    </td>

                    {/* SECTION 5: STATUS */}
                    <td className="p-4 sm:p-5 align-top" onClick={(e) => e.stopPropagation()}>
                      <div className="pt-0.5 flex flex-col items-start gap-0.5 max-w-[12rem]">
                        {canWrite && order.shipping?.shippingStatus === 'Pending' && (
                          <button
                            onClick={() => handleSingleShipClick(order)}
                            className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs px-3.5 py-2 rounded-lg shadow-sm transition-colors"
                          >
                            Ship Order
                          </button>
                        )}
                        {!canWrite && order.shipping?.shippingStatus === 'Pending' && (
                          <span className="bg-amber-100 text-amber-800 font-bold text-xs px-3 py-1 rounded-full border border-amber-200">
                            Pending
                          </span>
                        )}
                        {order.shipping?.shippingStatus === "Booked" && (
                          <span className="bg-emerald-100 text-emerald-800 font-bold text-xs px-3 py-1 rounded-full border border-emerald-200">
                            Booked
                          </span>
                        )}
                        {order.shipping?.shippingStatus === "Cancelled" && (
                          <span className="bg-rose-100 text-rose-800 font-bold text-xs px-3 py-1 rounded-full border border-rose-200">
                            Cancelled
                          </span>
                        )}
                        {order.shipping?.shippingStatus === "RTO" && (
                          <span className="bg-red-100 text-red-800 font-bold text-xs px-3 py-1 rounded-full border border-red-200">
                            RTO
                          </span>
                        )}
                        {order.shipping?.shippingStatus === "Delivered" && (
                          <span className="bg-green-100 text-green-800 font-bold text-xs px-3 py-1 rounded-full border border-green-200">
                            Delivered
                          </span>
                        )}
                        {order.shipping?.shippingStatus === "In Transit" && (
                          <span className="bg-blue-100 text-blue-800 font-bold text-xs px-3 py-1 rounded-full border border-blue-200">
                            In Transit
                          </span>
                        )}
                        {order.shipping?.shippingStatus === "Shipped" && (
                          <span className="bg-blue-100 text-blue-800 font-bold text-xs px-3 py-1 rounded-full border border-blue-200">
                            Shipped
                          </span>
                        )}
                        {!['Pending', 'Booked', 'Cancelled','RTO','Delivered','In Transit','Shipped'].includes(order.shipping?.shippingStatus) && (
                          <span className="text-slate-400 italic text-xs">{order.shipping?.shippingStatus || "No Actions"}</span>
                        )}
                        <CurrentStatusRemark
                          trackingHistory={order.shipping?.trackingHistory}
                          shippingStatus={order.shipping?.shippingStatus || 'Pending'}
                          variant="table"
                        />
                      </div>
                    </td>

                    {/* SECTION 6: VIEW ACTIONS */}
                    <td
                      className="p-4 sm:p-5 align-top whitespace-nowrap text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex flex-col items-center gap-1.5">
                        <ViewDropdown
                          order={order}
                          onViewLabel={handleViewLabel}
                          onViewInvoice={handleViewInvoice}
                          onViewManifest={handleViewManifest}
                          onViewReversePickupDoc={handleViewReversePickupDoc}
                          onViewCompanyDocument={handleViewCompanyDocument}
                          onDownloadCompanyDocument={handleDownloadCompanyDocument}
                        />
                        {canWrite && canCancelShipment(order) && (
                          <button
                            type="button"
                            onClick={() => handleCancelShipment(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                            title="Cancel shipment"
                          >
                            <Ban className="w-3 h-3" />
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>

                  </tr>
                );
              })}
              {currentOrders.length === 0 && (
                <tr>
                  <td colSpan={headers.length + 1} className="p-10 text-center text-slate-400 font-medium">No matching order records found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* ================= PAGINATION CONTROL INTERFACE BAR ================= */}
        <div className="flex flex-col sm:flex-row justify-between items-center bg-white border border-gray-100 p-4 rounded-xl gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-500">Rows per page:</span>
            <select
              value={ordersPerPage}
              onChange={(e) => { 
                setOrdersPerPage(Number(e.target.value)); 
                setCurrentPage(1); 
              }}
              className="bg-slate-50 border border-gray-200 text-slate-700 font-bold text-xs rounded-lg py-1.5 px-2.5 focus:outline-none cursor-pointer"
            >
              <option value={20}>20 Rows</option>
              <option value={25}>25 Rows</option>
              <option value={50}>50 Rows</option>
              <option value={100}>100 Rows</option>
            </select>
            <span className="text-xs text-slate-400">
              Showing {totalOrders > 0 ? indexOfFirstOrder : 0} - {indexOfLastOrder} of {totalOrders} orders
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-lg border border-gray-200 text-slate-400 hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-white transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="text-xs font-bold text-slate-600 px-2">
              Page {currentPage} <span className="text-slate-400 font-medium">/ {totalPages}</span>
            </span>

            <button
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages || totalOrders === 0}
              className="p-2 rounded-lg border border-gray-200 text-slate-400 hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-white transition-all cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

      </div>

      {/* ================= ORDER DETAILS & TRACKING MODAL ================= */}
      <OrderDetailsModal 
        isOpen={isDetailsModalOpen}
        onClose={() => { setIsDetailsModalOpen(false); setSelectedOrderDetails(null); }}
        order={selectedOrderDetails}
        canWrite={canWrite}
        user={user}
        onDocumentsUpdated={handleOrderDocumentsUpdated}
        onViewDocument={handleViewCompanyDocument}
        onDownloadDocument={handleDownloadCompanyDocument}
        onOrderRefreshed={fetchOrders}
      />

      <CreateOrderDialog
        open={isCreateOrderOpen}
        onClose={() => setIsCreateOrderOpen(false)}
        user={user}
        isAdmin={hasGlobalAccess}
        companiesList={companiesList}
        defaultCompanyId={selectedCompany}
        onSuccess={fetchOrders}
      />

      <DocumentPreviewDialog
        open={preview.open}
        onClose={closePreview}
        title={preview.title}
        fileName={preview.fileName}
        url={preview.url}
        loading={preview.loading}
        error={preview.error}
      />

    </div>
  );
};

export default OrdersPage;