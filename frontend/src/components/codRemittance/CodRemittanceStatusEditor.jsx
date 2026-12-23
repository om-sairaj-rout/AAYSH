import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import CodRemittanceStatusBadge from "./CodRemittanceStatusBadge";

const MENU_Z = 2000;

const CodRemittanceStatusEditor = ({
  status,
  options = [],
  onTransition,
  disabled = false,
  dropdownId,
  openDropdownId,
  setOpenDropdownId,
}) => {
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const open = openDropdownId === dropdownId;
  const [position, setPosition] = useState({ top: 0, left: 0, placement: "bottom" });

  const editable = !disabled && options.length > 0;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuHeight = menu?.offsetHeight || 140;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placement =
      spaceBelow < menuHeight + 8 && spaceAbove > spaceBelow ? "top" : "bottom";
    const top =
      placement === "bottom" ? rect.bottom + 4 : rect.top - menuHeight - 4;
    let left = rect.left;
    const menuWidth = menu?.offsetWidth || 160;
    if (left + menuWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuWidth - 8);
    }
    setPosition({ top, left, placement });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, options.length, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpenDropdownId?.(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, setOpenDropdownId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      const t = e.target;
      if (triggerRef.current?.contains(t)) return;
      if (menuRef.current?.contains(t)) return;
      setOpenDropdownId?.(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, setOpenDropdownId]);

  if (!editable) {
    return <CodRemittanceStatusBadge status={status} />;
  }

  const menu =
    open &&
    createPortal(
      <div
        ref={menuRef}
        role="menu"
        className="fixed min-w-[10rem] rounded-xl border border-slate-200 bg-white py-1 shadow-lg text-xs"
        style={{ top: position.top, left: position.left, zIndex: MENU_Z }}
      >
        {options.map((opt) => (
          <button
            key={opt.action}
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left font-semibold text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setOpenDropdownId?.(null);
              onTransition?.(opt.action);
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>,
      document.body
    );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpenDropdownId?.(open ? null : dropdownId)}
        className="inline-flex items-center gap-0.5 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B2B4B]/30"
      >
        <CodRemittanceStatusBadge status={status} />
        <ChevronDown size={12} className="text-slate-500 shrink-0 -ml-0.5" aria-hidden />
      </button>
      {menu}
    </>
  );
};

export default CodRemittanceStatusEditor;