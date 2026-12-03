# CIRACLE Monthly Management Data Model

## Purpose
Build a repeatable monthly management report from January onward. Preserve uploaded originals, keep manual statements for comparison, and make the selected reporting value traceable to its source.

## Source hierarchy
1. Raw transaction / ERP exports are the primary evidence for values that can be recalculated from transaction rows.
2. Inventory and expense source exports are primary for their respective cost and balance facts.
3. The manually maintained operating P&L is a comparison/reference source, not an override of conflicting raw data.
4. Derived ratios and totals are calculated from accepted source values; they are never entered as independent facts.
5. If a value cannot be supported by available raw data, leave it pending / unconfirmed rather than silently replacing it.

## Monthly upload groups
- Sales detail: monthly Kingdee sales detail, ex-VAT revenue for company-level sales.
- Profit statement: source-level cost / gross-profit details, used for reconciliation against the manual operating P&L.
- Inventory balance: dated product-level balance and inventory value. Keep each as-of date version; newest valid month-end file is the current snapshot.
- Marketing / expense detail: platform promotion, external promotion, payroll, logistics, reimbursements, testing / filing and other expense records.
- Manual operating P&L: imported as a comparison copy. Never overwrite the original file or original values.

## Reporting dimensions
- Period: month, quarter, year; retain source period start/end and the upload timestamp.
- Sales: company sales revenue ex VAT, quantity, customer/channel, product code and product name.
- Online platforms: Tmall, JD, Douyin and Xiaohongshu shown separately on a VAT-inclusive basis for channel operations. Do not add these again to Kingdee company revenue.
- Cost / expenses: product cost, logistics, marketing, reimbursements, testing & filing, payroll & insurance, other, taxes and separately identified adjustments.
- Inventory: product code (case-insensitive), product name, warehouse, as-of date, quantity, unit cost and inventory value.

## Reconciliation rules
- Compare each manual monthly P&L metric with the corresponding raw-data-derived value.
- Store raw value, manual value, difference, selected value, selected source and review explanation.
- Default selection is raw data when both values exist and the metric is supported by raw data.
- If source data is incomplete or not comparable (e.g. VAT basis mismatch, different period, missing expense file), mark as pending / needs review; do not treat missing as zero.
- Preserve historical source files and superseded rows for auditability.

## Status definitions
- Unreviewed: uploaded and parsed, not yet reconciled.
- Reconciled: source and period have been checked.
- Superseded: replaced by a newer valid source version; retain for history.
- Excluded: intentionally excluded with an explanation.
- Confirmed monthly report: all required source categories are present and reconciliations are accepted. Draft / incomplete months remain visibly provisional.

## Dashboard sections
1. Executive overview: monthly sales, gross profit, operating profit, margin, target attainment, MoM / YoY.
2. Revenue: monthly trend, channel / customer, product and quantity breakdown.
3. Profit & loss: revenue, product cost, gross profit, each expense category, operating profit and ratios.
4. Marketing: spend by platform / activity, spend-to-sales ratio and monthly trend.
5. Inventory: month-end value, product quantities, movement, and replenishment / slow-stock screening.
6. Reconciliation: manual vs raw values, differences, source references and unresolved issues.
7. Data completeness: files received, period coverage, missing categories, validation errors and confirmation status.

## Current limitations
- November expense data and the corrected November Kingdee inventory snapshot are pending.
- The previously uploaded four-platform profit rows cover November 20–30 only; they are not a full-month platform result.
- A blank source cell is unknown / not yet received, not zero.
- Sales quantities can include samples and gifts; paid sales quantity must remain distinguishable where the source supports it.

## Finance upload workflow
- The finance page accepts one source file at a time with an explicit reporting month and document type: Kingdee sales detail, Kingdee profit statement, inventory balance, marketing spend, other expense detail, or manual operating P&L.
- Upload stores the original workbook in the private storage bucket and archives rows from every worksheet in `raw_records`, tagged with the selected document type and sheet name.
- The same SHA-256 file content is not archived twice. A changed/corrected file is stored as a new version; earlier source files and rows remain available.
- Uploading is archival only. It does not automatically write to confirmed monthly financial values. Field extraction, validation, reconciliation and confirmation are separate stages.
- The selected reporting month is explicit; transaction dates found in source rows are preserved as row metadata where recognized. If a file covers a different period, the mismatch must be reviewed rather than silently reassigned.
