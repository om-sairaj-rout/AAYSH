import { useCallback, useEffect, useState } from "react";
import { Building2, Plus, Pencil, CheckCircle2, Trash2 } from "lucide-react";
import { toast } from "../../utils/toast";
import {
  listUserBankAccounts,
  createUserBankAccount,
  updateUserBankAccount,
  setActiveUserBankAccount,
  deactivateUserBankAccount,
  deleteUserBankAccount,
} from "../../api/codRemittanceAPI";

const emptyForm = () => ({
  accountHolderName: "",
  bankName: "",
  accountNumber: "",
  confirmAccountNumber: "",
  ifscCode: "",
  accountType: "current",
});

const CompanyBankAccountsSection = ({ canEdit }) => {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [activateTarget, setActivateTarget] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await listUserBankAccounts();
      setAccounts(res.accounts || []);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setForm(emptyForm());
    setModal({ mode: "add" });
  };

  const openEdit = (account) => {
    setForm({
      accountHolderName: account.accountHolderName || "",
      bankName: account.bankName || "",
      accountNumber: "",
      confirmAccountNumber: "",
      ifscCode: account.ifscCode || "",
      accountType: account.accountType || "current",
    });
    setModal({ mode: "edit", account });
  };

  const closeModal = () => {
    if (saving) return;
    setModal(null);
    setForm(emptyForm());
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.accountHolderName || !form.bankName || !form.ifscCode) {
      toast.error("Please fill all required fields");
      return;
    }
    if (modal.mode === "add") {
      if (!form.accountNumber || !form.confirmAccountNumber) {
        toast.error("Account number and confirmation are required");
        return;
      }
      if (form.accountNumber !== form.confirmAccountNumber) {
        toast.error("Account numbers do not match");
        return;
      }
    } else if (form.accountNumber && form.accountNumber !== form.confirmAccountNumber) {
      toast.error("Account numbers do not match");
      return;
    }

    try {
      setSaving(true);
      if (modal.mode === "add") {
        await createUserBankAccount(form);
        toast.success("Bank account added — pending verification");
      } else {
        const body = { ...form };
        if (!body.accountNumber) delete body.accountNumber;
        await updateUserBankAccount(modal.account._id, body);
        toast.success("Bank account updated");
      }
      closeModal();
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const refreshAccounts = async (res) => {
    if (res?.accounts) {
      setAccounts(res.accounts);
    } else {
      await load();
    }
  };

  const confirmActivate = async () => {
    if (!activateTarget) return;
    try {
      setSaving(true);
      const res = await setActiveUserBankAccount(activateTarget._id);
      toast.success("Active payout account updated");
      setActivateTarget(null);
      await refreshAccounts(res);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    try {
      setSaving(true);
      const res = await deactivateUserBankAccount(deactivateTarget._id);
      toast.success("Account deactivated. COD payouts are paused until you set another active account.");
      setDeactivateTarget(null);
      await refreshAccounts(res);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      const res = await deleteUserBankAccount(deleteTarget._id);
      toast.success("Bank account removed");
      setDeleteTarget(null);
      await refreshAccounts(res);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <Building2 size={18} className="text-[#1B2B4B]" />
        <h2 className="text-sm font-bold text-[#1B2B4B]">Company Bank Accounts</h2>
        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="ml-auto inline-flex items-center gap-1 rounded-xl bg-[#1B2B4B] px-3 py-1.5 text-xs font-bold text-white"
          >
            <Plus size={14} />
            Add Account
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading bank accounts…</p>
      ) : accounts.length === 0 ? (
        <div className="text-center py-8">
          <p className="text-sm text-slate-500 mb-4">No bank accounts yet.</p>
          {canEdit && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1 rounded-xl bg-[#1B2B4B] px-4 py-2 text-sm font-bold text-white"
            >
              <Plus size={16} />
              Add Account
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {accounts.map((account) => (
            <div
              key={account._id}
              className={`rounded-xl border p-4 ${
                account.isActive ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200 bg-slate-50/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-[#1B2B4B]">{account.bankName}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{account.accountHolderName}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      account.isActive
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {account.isActive ? "Active" : "Inactive"}
                  </span>
                </div>
              </div>
              <dl className="mt-3 text-xs text-slate-600 space-y-1">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Account</dt>
                  <dd className="font-mono">{account.accountNumberMasked}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">IFSC</dt>
                  <dd>{account.ifscCode}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Type</dt>
                  <dd className="capitalize">{account.accountType}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Verification</dt>
                  <dd className="text-right font-medium text-[#1B2B4B]">
                    {account.verificationDisplayLabel}
                  </dd>
                </div>
              </dl>
              {account.verificationRemarks ? (
                <p className="text-xs text-amber-800 mt-2">{account.verificationRemarks}</p>
              ) : null}
              {canEdit && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1B2B4B]"
                    onClick={() => openEdit(account)}
                  >
                    <Pencil size={12} />
                    Edit Details
                  </button>
                  {account.canActivate && !account.isActive && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"
                      onClick={() => setActivateTarget(account)}
                    >
                      <CheckCircle2 size={12} />
                      Set as Active
                    </button>
                  )}
                  {account.isActive &&
                    (account.canDeactivate ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-800"
                        onClick={() => setDeactivateTarget(account)}
                      >
                        Deactivate
                      </button>
                    ) : account.deactivateBlockReason ? (
                      <span
                        className="text-[10px] text-amber-800"
                        title={account.deactivateBlockReason}
                      >
                        {account.deactivateBlockReason}
                      </span>
                    ) : null)}
                  {account.canDelete ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-bold text-red-600 ml-auto"
                      onClick={() => setDeleteTarget(account)}
                    >
                      <Trash2 size={12} />
                      Delete
                    </button>
                  ) : (
                    <span
                      className="text-[10px] text-slate-400 ml-auto max-w-[12rem] text-right"
                      title={account.deleteBlockReason}
                    >
                      {account.deleteBlockReason}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-[#1B2B4B]">
              {modal.mode === "add" ? "Add Bank Account" : "Edit Bank Account"}
            </h3>
            <form onSubmit={handleSave} className="mt-4 grid gap-3">
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder="Account holder name"
                value={form.accountHolderName}
                onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })}
                required
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder="Bank name"
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                required
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder={
                  modal.mode === "edit"
                    ? "New account number (leave blank to keep current)"
                    : "Account number"
                }
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                required={modal.mode === "add"}
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                placeholder="Confirm account number"
                value={form.confirmAccountNumber}
                onChange={(e) => setForm({ ...form, confirmAccountNumber: e.target.value })}
                required={modal.mode === "add" || Boolean(form.accountNumber)}
              />
              <input
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                placeholder="IFSC"
                value={form.ifscCode}
                onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                required
              />
              <select
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                value={form.accountType}
                onChange={(e) => setForm({ ...form, accountType: e.target.value })}
              >
                <option value="current">Current</option>
                <option value="savings">Savings</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl border text-sm"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold disabled:opacity-50"
                >
                  {modal.mode === "add" ? "Save Account" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deactivateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-[#1B2B4B]">Deactivate payout account?</h3>
            <p className="text-sm text-slate-600 mt-2">
              <strong>{deactivateTarget.bankName}</strong> ({deactivateTarget.accountNumberMasked}) will
              no longer receive COD payouts until you activate another verified account.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                onClick={() => setDeactivateTarget(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-amber-700 text-white text-sm font-bold"
                onClick={confirmDeactivate}
                disabled={saving}
              >
                Deactivate
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-[#1B2B4B]">Delete bank account?</h3>
            <p className="text-sm text-slate-600 mt-2">
              Remove <strong>{deleteTarget.bankName}</strong> (
              {deleteTarget.accountNumberMasked}) from your company? Completed payouts and records are
              not affected.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                onClick={() => setDeleteTarget(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
                onClick={confirmDelete}
                disabled={saving}
              >
                Delete Account
              </button>
            </div>
          </div>
        </div>
      )}

      {activateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-[#1B2B4B]">Set active payout account?</h3>
            <p className="text-sm text-slate-600 mt-2">
              Future COD payouts will use{" "}
              <strong>{activateTarget.bankName}</strong> ({activateTarget.accountNumberMasked}). Ongoing
              payouts are not affected.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                onClick={() => setActivateTarget(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold"
                onClick={confirmActivate}
                disabled={saving}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CompanyBankAccountsSection;