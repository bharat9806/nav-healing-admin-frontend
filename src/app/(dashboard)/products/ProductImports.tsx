"use client";
import { useState, useRef, useEffect } from "react";
import type { Company } from "@/types";
import { isAxiosError } from "axios";
import api from "@/lib/api";
import { Usage } from "@/components/ai/Assistant";
import Dialog from "@/components/ui/Dialog";
import s from "./products.module.scss";
type CategoryOption = {
  id: number;
  name: string;
  subcategories: { id: number; name: string }[];
};

type ImportPreviewRow = {
  rowNumber: number;
  name: string;
  description: string;
  price: number;
  category: string;
  subcategory: string;
  isActive: boolean;
  currentStock: number;
  reorderLevel: number;
  expiryDate: string | null;
  sku: string;
  companyId: number | null;
  companyName: string | null;
  plannedSku: string;
  status: "new" | "update" | "duplicate";
  match: {
    id: number;
    sku: string;
    name: string;
    price: number | string;
    category: string;
    currentStock: number;
  } | null;
};

type ImportPreview = {
  ai?: { suggested: number; columns: string[] };
  rows: ImportPreviewRow[];
  summary: { total: number; new: number; update: number; duplicate: number };
};

type DuplicateDecision = "skip" | "create" | "update";

export default function ProductImports({
  companyOptions,
  categoryOptions,
  onSaved,
  allowAI,
}: {
  companyOptions: Company[];
  categoryOptions: CategoryOption[];
  onSaved?: () => void;
  allowAI?: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (allowAI === undefined)
      api
        .get("/ai/status")
        .then((r) => setEnabled(r.data.imports))
        .catch(() => {});
  }, [allowAI]);
  const [fileName, setFileName] = useState("");
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [importError, setImportError] = useState("");
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(
    null,
  );
  const [duplicateDecisions, setDuplicateDecisions] = useState<
    Record<number, DuplicateDecision>
  >({});
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState("");

  const [downloading, setDownloading] = useState(false);
  const downloadProductTemplate = async () => {
    setDownloading(true);
    setImportError("");
    setImportMessage("");
    try {
      const [categories, companies, { buildProductTemplate }] =
        await Promise.all([
          api.get<CategoryOption[]>("/categories"),
          api.get<Company[]>("/companies"),
          import("@/lib/productTemplate"),
        ]);
      const buffer = await buildProductTemplate(
        categories.data.map((c) => c.name),
        companies.data.map((c) => c.name),
      );
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(buffer)], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "Nav-Healing-Products.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      setImportError(
        error instanceof Error && error.message.startsWith("No active ")
          ? error.message
          : "Unable to load the product template. Check your connection and retry.",
      );
    } finally {
      setDownloading(false);
    }
  };

  const [aiOpen, setAiOpen] = useState(false);
  const [aiCompany, setAiCompany] = useState("");
  const [aiFile, setAiFile] = useState<File | null>(null);
  const [aiAttempt, setAiAttempt] = useState(0);
  const handleImportClick = () => {
    setImportError("");
    setImportMessage("");
    importInputRef.current?.click();
  };

  const extractApiError = (error: unknown, fallback: string) => {
    const responseData = isAxiosError(error) ? error.response?.data : undefined;
    const details = (responseData as { errors?: string[] } | undefined)?.errors;
    if (Array.isArray(details) && details.length > 0)
      return details.join(" • ");
    return typeof responseData?.message === "string"
      ? responseData.message
      : fallback;
  };

  // Step 1: upload the sheet and get a classified preview (no DB writes).
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await previewFile(file, false);
  };

  const previewFile = async (file: File, ai: boolean) => {
    if (importing) return;
    setImporting(true);
    setFileName(file.name.slice(0, 255));
    setImportError("");
    setImportMessage("");

    const fd = new FormData();
    fd.append("file", file);

    try {
      if (ai && aiCompany) fd.append("company", aiCompany);
      const response = await api.post<ImportPreview>(
        ai ? "/ai/products/preview" : "/products/import/preview",
        fd,
        {
          headers: { "Content-Type": "multipart/form-data" },
        },
      );
      const preview = response.data;
      const decisions: Record<number, DuplicateDecision> = {};
      preview.rows.forEach((row) => {
        if (row.status === "duplicate") decisions[row.rowNumber] = "skip";
      });
      setDuplicateDecisions(decisions);
      setCommitError("");
      if (ai) {
        setAiOpen(false);
        setAiFile(null);
        setAiCompany("");
      }
      setChoosing(false);
      setImportPreview(preview);
    } catch (error) {
      setImportError(extractApiError(error, "Failed to read the Excel file"));
    } finally {
      if (ai) {
        setAiAttempt((n) => n + 1);
        window.dispatchEvent(new Event("nav-budget"));
      }
      setImporting(false);
    }
  };

  const reviewCategory = (row: ImportPreviewRow) => {
    if (!importPreview?.ai || !categoryOptions.length) return row.category;
    return (
      <select
        className={s.reviewCategory}
        aria-label={`Category for ${row.name} on row ${row.rowNumber}`}
        value={row.category}
        disabled={committing}
        onChange={(event) => {
          const category = event.target.value;
          setImportPreview(
            (prev) =>
              prev && {
                ...prev,
                rows: prev.rows.map((item) =>
                  item.rowNumber === row.rowNumber
                    ? { ...item, category }
                    : item,
                ),
              },
          );
        }}
      >
        {categoryOptions.map((c) => (
          <option key={c.id} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>
    );
  };

  // Step 2: send the reviewed rows to be applied in one transaction.
  const handleCommitImport = async () => {
    if (!importPreview) return;
    setCommitting(true);
    setCommitError("");

    const rows = importPreview.rows.map((row) => {
      const base = {
        name: row.name,
        description: row.description || undefined,
        price: Number(row.price),
        category: row.category,
        subcategory: row.subcategory || undefined,
        isActive: row.isActive,
        currentStock: row.currentStock,
        reorderLevel: row.reorderLevel,
        expiryDate: row.expiryDate || undefined,
        companyId: row.companyId ?? undefined,
      };
      if (row.status === "update") {
        if (duplicateDecisions[row.rowNumber] !== "update")
          return { ...base, action: "skip" as const };
        return { ...base, action: "update" as const, targetSku: row.sku };
      }
      if (row.status === "duplicate") {
        const decision = duplicateDecisions[row.rowNumber] ?? "skip";
        if (decision === "update" && row.match) {
          return {
            ...base,
            action: "update" as const,
            targetSku: row.match.sku,
          };
        }
        if (decision === "create") {
          return {
            ...base,
            action: "create" as const,
            sku: row.sku || undefined,
          };
        }
        return { ...base, action: "skip" as const };
      }
      return { ...base, action: "create" as const, sku: row.sku || undefined };
    });

    try {
      const response = await api.post<{
        message: string;
        createdCount: number;
        updatedCount: number;
        skippedCount: number;
      }>("/products/import/commit", {
        rows,
        fileName,
        assisted: Boolean(importPreview.ai),
      });
      setImportMessage(
        `${response.data.message}. Created: ${response.data.createdCount}, Updated: ${response.data.updatedCount}, Skipped: ${response.data.skippedCount}.`,
      );
      setImportPreview(null);
      setDuplicateDecisions({});
      onSaved?.();
    } catch (error) {
      setCommitError(extractApiError(error, "Failed to import products"));
    } finally {
      setCommitting(false);
    }
  };

  const closeImportPreview = () => {
    setImportPreview(null);
    setDuplicateDecisions({});
    setCommitError("");
  };

  const tools = (
    <div className={s.importTools}>
      <button
        className={s.importOption}
        disabled={importing}
        onClick={handleImportClick}
      >
        <strong>Import Excel</strong>
        <span>Upload a completed product template.</span>
      </button>
      {(allowAI ?? enabled) && (
        <button
          className={s.importOption}
          disabled={importing}
          onClick={() => {
            setImportError("");
            setImportMessage("");
            setChoosing(false);
            setAiOpen(true);
          }}
        >
          <strong>AI Import</strong>
          <span>
            Match columns and suggest categories for a different spreadsheet.
          </span>
        </button>
      )}
      <div className={s.resources}>
        <button
          className={s.exportBtn}
          onClick={downloadProductTemplate}
          disabled={downloading}
        >
          {downloading ? "Preparing…" : "Download Excel template"}
        </button>
        <a
          className={s.exportBtn}
          href="/templates/product-guide.pdf"
          target="_blank"
          rel="noopener noreferrer"
        >
          PDF guide ↗
        </a>
      </div>
    </div>
  );
  return (
    <>
      {onSaved ? (
        <button
          className={s.exportBtn}
          disabled={importing}
          onClick={() => {
            setImportMessage("");
            setImportError("");
            setChoosing(true);
          }}
        >
          {importing ? "Reading…" : "Import products"}
        </button>
      ) : (
        tools
      )}
      {choosing && (
        <Dialog
          onClose={() => setChoosing(false)}
          className={s.overlay}
          closeDisabled={importing}
        >
          <div className={s.aiPanel}>
            <div className={s.chooserTitle}>
              <h2>Import products</h2>
              <button
                className={s.exportBtn}
                disabled={importing}
                onClick={() => setChoosing(false)}
              >
                Close
              </button>
            </div>
            {tools}
            {importing && <p role="status">Reading spreadsheet…</p>}
            {importError && (
              <p role="alert" className={s.error}>
                {importError}
              </p>
            )}
          </div>
        </Dialog>
      )}
      <input
        ref={importInputRef}
        type="file"
        accept=".xlsx,.xls"
        onChange={handleImportFile}
        style={{ display: "none" }}
      />
      {!choosing && !aiOpen && (importMessage || importError) && (
        <div role="status" className={importError ? s.error : s.importSuccess}>
          {importError || importMessage}
        </div>
      )}
      {aiOpen && (
        <Dialog
          className={s.overlay}
          closeDisabled={importing}
          onClose={() => {
            setAiOpen(false);
            setAiFile(null);
            setImportError("");
          }}
        >
          <div className={s.aiPanel}>
            <h3>AI product import</h3>
            <Usage refresh={aiAttempt} />
            <p>
              Choose an Excel file with product names and prices. Qty becomes
              opening stock. AI maps unfamiliar headings and suggests missing
              categories. Review every row before saving.
            </p>
            <label>
              Default company for rows without a company or SKU
              <select
                disabled={importing}
                value={aiCompany}
                onChange={(e) => setAiCompany(e.target.value)}
              >
                <option value="">Use the spreadsheet only</option>
                {companyOptions.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.skuPrefix})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Excel workbook · up to 100 products, 5 MB
              <input
                disabled={importing}
                type="file"
                accept=".xls,.xlsx"
                onChange={(e) => {
                  setAiFile(e.target.files?.[0] ?? null);
                  setImportError("");
                }}
              />
            </label>
            <small>
              Use the Products sheet or first sheet. Only upload product data.
              OpenAI may receive headers, product names and available
              categories. No automatic changes.
            </small>
            {importError && (
              <div role="alert" className={s.error}>
                {importError}
              </div>
            )}
            <div className={s.deleteActions}>
              <button
                className={s.deleteCancelBtn}
                disabled={importing}
                onClick={() => {
                  setAiOpen(false);
                  setAiFile(null);
                  setImportError("");
                }}
              >
                Cancel
              </button>
              <button
                className={s.addBtn}
                disabled={!aiFile || importing}
                onClick={() => {
                  if (aiFile) void previewFile(aiFile, true);
                }}
              >
                {importing ? "Preparing preview…" : "Preview products"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {importPreview && (
        <Dialog
          className={s.overlay}
          onClose={closeImportPreview}
          closeDisabled={committing}
        >
          <div className={s.importModal}>
            <h3 className={s.importTitle}>Review Import</h3>
            <p className={s.importSummary}>
              {importPreview.summary.total} rows —{" "}
              <span className={s.importChipNew}>
                {importPreview.summary.new} new
              </span>{" "}
              <span className={s.importChipUpdate}>
                {importPreview.summary.update} existing SKUs
              </span>{" "}
              <span className={s.importChipDup}>
                {importPreview.summary.duplicate} possible duplicates
              </span>
            </p>
            <p className={s.importHint}>
              Nothing is saved until you confirm. Existing products are skipped
              by default. Choosing Update replaces details, including stock.
              Blank fields can reset existing values.
            </p>

            <div className={s.importScroll}>
              {importPreview.ai && (
                <div className={s.aiNotice}>
                  <strong>
                    AI preview · {importPreview.ai.suggested} category
                    suggestions
                  </strong>
                  <p>{importPreview.ai.columns.join(" · ")}</p>
                  {importPreview.rows.some(
                    (row) => Number(row.price) === 0,
                  ) && (
                    <strong>
                      Check rows with a zero price before confirming.
                    </strong>
                  )}
                  <p>
                    Check prices and stock. Choose a different category in the
                    dropdown if needed.
                  </p>
                  <Usage />
                </div>
              )}
              {importPreview.summary.duplicate > 0 && (
                <div className={s.importSection}>
                  <h4 className={s.importSectionTitle}>
                    Possible duplicates — choose what to do
                  </h4>
                  {importPreview.rows
                    .filter((r) => r.status === "duplicate")
                    .map((row) => (
                      <div key={row.rowNumber} className={s.importDupCard}>
                        <div className={s.importDupCompare}>
                          <div>
                            <span className={s.importDupLabel}>
                              In your sheet
                            </span>
                            <strong>{row.name}</strong>
                            <span className={s.importDupMeta}>
                              ₹{row.price} · {reviewCategory(row)}
                              {row.companyName ? ` · ${row.companyName}` : ""}
                            </span>
                          </div>
                          <div>
                            <span className={s.importDupLabel}>
                              Already in system
                            </span>
                            <strong>{row.match?.name}</strong>
                            <span className={s.importDupMeta}>
                              ₹{Number(row.match?.price)} · {row.match?.sku} ·
                              stock {row.match?.currentStock}
                            </span>
                          </div>
                        </div>
                        <div className={s.importDupActions}>
                          {(
                            [
                              ["skip", "Skip"],
                              ["update", "Update existing"],
                              ["create", "Create anyway"],
                            ] as [DuplicateDecision, string][]
                          ).map(([value, label]) => (
                            <label key={value} className={s.importDupOption}>
                              <input
                                type="radio"
                                name={`dup-${row.rowNumber}`}
                                checked={
                                  (duplicateDecisions[row.rowNumber] ??
                                    "skip") === value
                                }
                                onChange={() =>
                                  setDuplicateDecisions((prev) => ({
                                    ...prev,
                                    [row.rowNumber]: value,
                                  }))
                                }
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {importPreview.summary.new > 0 && (
                <div className={s.importSection}>
                  <h4 className={s.importSectionTitle}>
                    New products (will be created)
                  </h4>
                  <table className={s.importTable}>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>SKU</th>
                        <th>Company</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.rows
                        .filter((r) => r.status === "new")
                        .map((row) => (
                          <tr key={row.rowNumber}>
                            <td>{row.name}</td>
                            <td>{row.plannedSku || "—"}</td>
                            <td>{row.companyName || "—"}</td>
                            <td>{reviewCategory(row)}</td>
                            <td>₹{row.price}</td>
                            <td>{row.currentStock}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}

              {importPreview.summary.update > 0 && (
                <div className={s.importSection}>
                  <h4 className={s.importSectionTitle}>
                    Existing SKUs (select only the products to replace)
                  </h4>
                  <table className={s.importTable}>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Name</th>
                        <th>New price</th>
                        <th>New stock</th>
                        {importPreview.ai && <th>Category</th>}
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.rows
                        .filter((r) => r.status === "update")
                        .map((row) => (
                          <tr key={row.rowNumber}>
                            <td>{row.sku}</td>
                            <td>{row.name}</td>
                            <td>₹{row.price}</td>
                            <td>{row.currentStock}</td>
                            {importPreview.ai && <td>{reviewCategory(row)}</td>}
                            <td>
                              <label>
                                <input
                                  type="checkbox"
                                  disabled={committing}
                                  checked={
                                    duplicateDecisions[row.rowNumber] ===
                                    "update"
                                  }
                                  onChange={(event) => {
                                    const action = event.target.checked
                                      ? "update"
                                      : "skip";
                                    setDuplicateDecisions((prev) => ({
                                      ...prev,
                                      [row.rowNumber]: action,
                                    }));
                                  }}
                                />{" "}
                                Update
                              </label>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {commitError && <div className={s.error}>{commitError}</div>}

            <div className={s.deleteActions}>
              <button
                onClick={closeImportPreview}
                className={s.deleteCancelBtn}
                disabled={committing}
              >
                Cancel
              </button>
              <button
                onClick={handleCommitImport}
                className={s.addBtn}
                disabled={committing}
              >
                {committing ? "Importing..." : "Confirm Import"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
