import { useState, useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { canViewPath, isUnrestrictedAdmin } from "../utils/permissions";
import {
  getTicketUnreadCount,
  getAdminTicketUnreadCount,
} from "../api/ticketsAPI";
import {
  LayoutDashboard,
  FileChartColumn,
  MapPinCheck,
  MapPin,
  SlidersHorizontal,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  PackageCheck,
  Package,
  ShoppingBag,
  Barcode,
  Users,
  ArrowLeftRight,
  Headphones,
  RefreshCw,
  Calculator,
  IndianRupee,
  Wallet,
} from "lucide-react";
import { TICKET_UNREAD_CHANGED_EVENT } from "../utils/ticketHelpers";
import aayshlogo from "../assets/aaysh_logo.png";

const NAVY = "#1B2B4B";
const NAVY_DARK = "#152238";

const SideBar = ({ isOpen, setIsOpen, isCollapsed = false, onToggleCollapsed }) => {
  const [openMenus, setOpenMenus] = useState({});
  const [collapsedFlyout, setCollapsedFlyout] = useState(null);
  const [ticketUnreadCount, setTicketUnreadCount] = useState(0);
  const { canManageTeam, user } = useSelector((state) => state.auth);
  const location = useLocation();

  useEffect(() => {
    const loadUnread = async () => {
      try {
        if (isUnrestrictedAdmin(user)) {
          const res = await getAdminTicketUnreadCount();
          setTicketUnreadCount(res.count || 0);
        } else if (canViewPath(user, "/admin/tickets")) {
          const res = await getAdminTicketUnreadCount();
          setTicketUnreadCount(res.count || 0);
        } else if (canViewPath(user, "/contact")) {
          const res = await getTicketUnreadCount();
          setTicketUnreadCount(res.count || 0);
        } else {
          setTicketUnreadCount(0);
        }
      } catch {
        setTicketUnreadCount(0);
      }
    };

    loadUnread();
    const timer = setInterval(loadUnread, 30000);
    window.addEventListener(TICKET_UNREAD_CHANGED_EVENT, loadUnread);
    return () => {
      clearInterval(timer);
      window.removeEventListener(TICKET_UNREAD_CHANGED_EVENT, loadUnread);
    };
  }, [user, location.pathname]);

  const toggleMenu = (name) => {
    setOpenMenus((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const menuItems = [
    {
      section: "MAIN",
      items: [
        {
          name: "Dashboard",
          icon: <LayoutDashboard size={20} />,
          path: "/dashboard",
        },
      ],
    },
    {
      section: "Reports",
      items: [
        {
          name: "Orders",
          icon: <ShoppingBag size={20} />,
          subItems: [
            { name: "All Orders", path: "/reports/all-orders" },
            { name: "Order Report", path: "/reports/orders" },
            { name: "Product Catalog", path: "/catalog/products" },
          ],
        },
        {
          name: "Rate Calculator",
          icon: <Calculator size={20} />,
          path: "/rate-calculator",
        },
        {
          name: "Wallet",
          icon: <Wallet size={20} />,
          path: "/wallet",
        },
        // {
        //   name: "COD Remittance",
        //   icon: <IndianRupee size={20} />,
        //   path: "/cod-remittance",
        // },
      ],
    },
    {
      section: "Upload Management",
      items: [
        {
          name: "Upload",
          icon: <FileChartColumn size={20} />,
          subItems: [
            { name: "Upload Report", path: "/upload/order-reports" },
            { name: "Excel Template", path: "/upload/template" },
          ],
        },
      ],
    },
    {
      section: "Update Management",
      adminOnly: true,
      items: [
        {
          name: "Awb Management",
          icon: <Barcode size={20} />,
          path: "/update/AWB",
        },
        {
          name: "Delhivery AWB Pool",
          icon: <Package size={20} />,
          path: "/update/delhivery-awb",
        },
        {
          name: "Serviceability Management",
          icon: <MapPinCheck size={20} />,
          path: "/update/serviceability",
        },
        {
          name: "Pincode Zone Management",
          icon: <MapPin size={20} />,
          path: "/update/pincode-zones",
        },
        {
          name: "Courier Priority Management",
          icon: <SlidersHorizontal size={20} />,
          path: "/update/courier-priority",
        },
        {
          name: "Rate Management",
          icon: <IndianRupee size={20} />,
          path: "/update/rates",
        },
        {
          name: "Invoice Generation",
          icon: <IndianRupee size={20} />,
          path: "/update/invoice-generation",
        },
        {
          name: "Order Update Management",
          icon: <RefreshCw size={20} />,
          path: "/update/order-updates",
        },
        {
          name: "Update Status",
          icon: <FileChartColumn size={20} />,
          path: "/update/status",
        },
        {
          name: "COD Remittance",
          icon: <IndianRupee size={20} />,
          path: "/update/cod-remittance",
        },
      ],
    },
    {
      section: "Pickup details",
      items: [
        {
          name: "Pickup Management",
          icon: <PackageCheck size={20} />,
          path: "/pickup",
        },
        {
          name: "Reverse Pickup",
          icon: <ArrowLeftRight size={20} />,
          path: "/pickup/reverse",
        },
      ],
    },
    {
      section: "Support",
      items: [
        {
          name: "Support & Complaints",
          icon: <Headphones size={20} />,
          path: "/contact",
        },
      ],
    },
    {
      section: "Settings",
      adminOnly: true,
      items: [
        {
          name: "Ticket Management",
          icon: <Headphones size={20} />,
          path: "/admin/tickets",
        },
        {
          name: "Users",
          icon: <Users size={20} />,
          subItems: [
            { name: "Registration Overview", path: "/user/registrations" },
            { name: "Create User Account", path: "/user/create-account" },
            { name: "Edit User Profile", path: "/user/edit-account" },
            { name: "Remove User Account", path: "/user/remove-account" },
          ],
        },
      ],
    },
    ...(canManageTeam
      ? [
          {
            section: "Company",
            items: [
              {
                name: "Team Management",
                icon: <Users size={20} />,
                path: "/company/team",
              },
            ],
          },
        ]
      : []),
  ];

  const canShowPath = (path) => {
    if (isUnrestrictedAdmin(user)) return true;
    return canViewPath(user, path);
  };

  const filteredMenu = menuItems
    .map((group) => ({
      ...group,
      items: group.items
        .map((item) => {
          if (item.subItems) {
            const subItems = item.subItems.filter((sub) => canShowPath(sub.path));
            return subItems.length ? { ...item, subItems } : null;
          }
          if (item.path && !canShowPath(item.path)) return null;
          return item;
        })
        .filter(Boolean),
    }))
    .filter((group) => group.items.length > 0);

  const getUnreadForPath = (path) => {
    if (path === "/contact" && user?.role !== "admin" && canViewPath(user, "/contact")) return ticketUnreadCount;
    if (path === "/admin/tickets" && (isUnrestrictedAdmin(user) || canViewPath(user, "/admin/tickets"))) return ticketUnreadCount;
    return 0;
  };

  const renderUnreadBadge = (path) => {
    const count = getUnreadForPath(path);
    if (!count) return null;
    return (
      <span className="absolute top-2 right-2 inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#1B2B4B]" />
    );
  };

  const isSubItemActive = (subItems = []) =>
    subItems.some((sub) => location.pathname === sub.path);

  const parentLinkClass = (isActive, hasActiveChild) => {
    const active = isActive || hasActiveChild;
    const collapsed = isCollapsed
      ? "lg:justify-center lg:px-2 lg:gap-0 gap-3 pl-4 pr-3"
      : "gap-3 pl-4 pr-3";
    return `relative flex items-center py-3 rounded-l-2xl transition-all duration-200 ${collapsed} ${
      active
        ? "bg-white text-[#1B2B4B] font-semibold shadow-[4px_0_20px_rgba(0,0,0,0.08)] mr-0"
        : "text-white/65 hover:text-white hover:bg-white/10"
    }`;
  };

  const parentToggleClass = (isExpanded, hasActiveChild) => {
    const active = isExpanded || hasActiveChild;
    const collapsed = isCollapsed
      ? "lg:justify-center lg:px-2 justify-between pl-4 pr-3"
      : "justify-between pl-4 pr-3";
    return `relative flex items-center py-3 rounded-l-2xl cursor-pointer transition-all duration-200 ${collapsed} ${
      active
        ? "bg-white/12 text-white"
        : "text-white/65 hover:text-white hover:bg-white/10"
    }`;
  };

  return (
    <aside
      className={`
      fixed inset-y-0 left-0 z-50 lg:z-0 lg:sticky lg:top-0
      h-screen flex flex-col overflow-hidden
      transition-[transform,width] duration-300 ease-in-out
      shadow-[4px_0_24px_rgba(27,43,75,0.18)]
      w-64 ${isCollapsed ? "lg:w-[4.5rem]" : "lg:w-64"}
      ${isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
    `}
      style={{ backgroundColor: NAVY, borderRight: `1px solid ${NAVY_DARK}` }}
    >
      {/* Logo */}
      <div className="shrink-0 pt-6 pb-5 px-4 flex items-center justify-between gap-2">
        <div
          className={`flex items-center gap-3 min-w-0 ${
            isCollapsed ? "lg:hidden" : ""
          }`}
        >
          <div className="w-11 h-11 rounded-full bg-white flex items-center justify-center shadow-md overflow-hidden shrink-0">
            <img src={aayshlogo} alt="AayshExpress" className="h-8 w-8 object-contain" />
          </div>
          <div>
            <p className="text-white font-bold text-sm leading-tight">Aaysh</p>
            <p className="text-white/45 text-[10px] font-semibold uppercase tracking-wider">
              Express
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-auto">
          {onToggleCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapsed}
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:flex w-9 h-9 rounded-lg items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isCollapsed ? (
                <ChevronRight size={20} strokeWidth={2.5} />
              ) : (
                <ChevronLeft size={20} strokeWidth={2.5} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="lg:hidden p-2 rounded-lg text-white/70 hover:bg-white/10 transition-colors"
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-6 no-scrollbar">
        {filteredMenu.map((group, idx) => (
          <div key={idx} className="mb-5">
            <p
              className={`text-[10px] font-bold text-white/35 mb-3 tracking-[0.14em] uppercase px-4 ${
                isCollapsed ? "lg:hidden" : ""
              }`}
            >
              {group.section}
            </p>
            <ul className="space-y-1">
              {group.items.map((item, i) => {
                const isExpanded = openMenus[item.name];
                const hasSubItems = item.subItems && item.subItems.length > 0;
                const hasActiveChild = hasSubItems && isSubItemActive(item.subItems);

                return (
                  <li key={i} className="relative">
                    {hasSubItems ? (
                      <>
                        <div
                          title={isCollapsed ? item.name : undefined}
                          onClick={() => {
                            if (isCollapsed) {
                              setCollapsedFlyout((prev) =>
                                prev === item.name ? null : item.name
                              );
                              return;
                            }
                            toggleMenu(item.name);
                          }}
                          className={parentToggleClass(
                            isCollapsed ? collapsedFlyout === item.name : isExpanded,
                            hasActiveChild
                          )}
                        >
                          <div
                            className={`flex items-center min-w-0 gap-3 ${
                              isCollapsed ? "lg:justify-center lg:w-full" : ""
                            }`}
                          >
                            <span className={hasActiveChild ? "text-white" : "text-white/70"}>
                              {item.icon}
                            </span>
                            <span
                              className={`text-[14px] font-medium truncate ${
                                isCollapsed ? "lg:hidden" : ""
                              }`}
                            >
                              {item.name}
                            </span>
                          </div>
                          <ChevronDown
                            size={16}
                            className={`shrink-0 text-white/50 transition-transform ${
                              isCollapsed ? "lg:hidden" : isExpanded ? "" : "-rotate-90"
                            }`}
                          />
                        </div>

                        {!isCollapsed && isExpanded && (
                          <ul className="mt-1 ml-5 pl-4 border-l border-white/15 space-y-0.5">
                            {item.subItems.map((sub, subIdx) => (
                              <li key={subIdx}>
                                <NavLink
                                  to={sub.path}
                                  onClick={() => setIsOpen(false)}
                                  className={({ isActive }) =>
                                    `block py-2.5 pr-3 text-[13px] rounded-lg transition-colors ${
                                      isActive
                                        ? "text-white font-semibold bg-white/10"
                                        : "text-white/50 hover:text-white hover:bg-white/5"
                                    }`
                                  }
                                >
                                  {sub.name}
                                </NavLink>
                              </li>
                            ))}
                          </ul>
                        )}

                        {isCollapsed && collapsedFlyout === item.name && (
                          <ul className="lg:absolute lg:left-full lg:top-0 lg:ml-2 lg:min-w-[11rem] lg:rounded-xl lg:border lg:border-white/10 lg:bg-[#152238] lg:py-2 lg:shadow-xl lg:z-[60]">
                            {item.subItems.map((sub, subIdx) => (
                              <li key={subIdx}>
                                <NavLink
                                  to={sub.path}
                                  onClick={() => {
                                    setIsOpen(false);
                                    setCollapsedFlyout(null);
                                  }}
                                  className={({ isActive }) =>
                                    `block px-4 py-2.5 text-[13px] transition-colors ${
                                      isActive
                                        ? "text-white font-semibold bg-white/10"
                                        : "text-white/60 hover:text-white hover:bg-white/5"
                                    }`
                                  }
                                >
                                  {sub.name}
                                </NavLink>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    ) : (
                      <NavLink
                        to={item.path}
                        end={item.path === "/pickup"}
                        title={isCollapsed ? item.name : undefined}
                        onClick={() => {
                          setIsOpen(false);
                          setCollapsedFlyout(null);
                        }}
                        className={({ isActive }) => parentLinkClass(isActive, false)}
                      >
                        {({ isActive }) => (
                          <>
                            <span className={isActive ? "text-[#1B2B4B]" : "text-white/70"}>
                              {item.icon}
                            </span>
                            <span
                              className={`text-[14px] font-medium truncate ${
                                isCollapsed ? "lg:hidden" : ""
                              }`}
                            >
                              {item.name}
                            </span>
                            {renderUnreadBadge(item.path)}
                          </>
                        )}
                      </NavLink>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 p-2 border-t border-white/10">
        <div
          className={`rounded-2xl bg-white/8 py-3 text-center ${
            isCollapsed ? "lg:px-1 px-4" : "px-4"
          }`}
        >
          <p
            className={`text-[10px] font-bold uppercase tracking-wider text-white/40 ${
              isCollapsed ? "lg:hidden" : ""
            }`}
          >
            Logistics Portal
          </p>
        </div>
      </div>
    </aside>
  );
};

export default SideBar;
