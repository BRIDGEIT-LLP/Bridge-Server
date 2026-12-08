'use strict';

const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const PAGE_WIDTH = 595.28; // A4 at 72dpi
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const DARK = rgb(0.13, 0.13, 0.13);
const GREY = rgb(0.45, 0.45, 0.45);

const formatInr = (amount) =>
    `Rs. ${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Replaces any character the given StandardFonts font can't encode (WinAnsi —
 * covers Latin-1 plus a handful of extras like em dash, but not e.g.
 * Devanagari, CJK or emoji) with '?', character by character. Without this, a
 * company name or address containing such a character throws inside
 * `page.drawText` and the whole PDF download 500s. Asking the font directly
 * (rather than guessing which code points WinAnsi covers) is what keeps this
 * correct for the characters WinAnsi does support oddly, like '—'.
 */
const sanitizeForPdf = (text, font) => {
    return Array.from(String(text ?? ''))
        .map((ch) => {
            try {
                font.widthOfTextAtSize(ch, 10);
                return ch;
            } catch {
                return '?';
            }
        })
        .join('');
};

/**
 * Renders a single-page invoice PDF matching the App Design prototype's
 * invoice modal (seller block, "Billed to", description, Membership/GST/Total
 * line items). Built with pdf-lib (already a dependency — see
 * watermark.service.js's addPdfWatermark) rather than adding a second PDF
 * library for one simple structured document.
 */
const generateInvoicePdf = async (invoice) => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let y = PAGE_HEIGHT - MARGIN;

    const draw = (text, { x = MARGIN, size = 11, f = font, color = DARK } = {}) => {
        page.drawText(String(text), { x, y, size, font: f, color });
    };

    draw(sanitizeForPdf(invoice.seller.name, bold), { size: 14, f: bold });
    y -= 16;
    draw(sanitizeForPdf(invoice.seller.address, font), { size: 10, color: GREY });
    if (invoice.seller.gstin) {
        y -= 14;
        draw(`GSTIN: ${sanitizeForPdf(invoice.seller.gstin, font)}`, { size: 10, color: GREY });
    }

    // Invoice number + date, right-aligned.
    const headerY = PAGE_HEIGHT - MARGIN;
    const invoiceLabel = `Invoice ${invoice.invoice_number}`;
    const invoiceLabelWidth = bold.widthOfTextAtSize(invoiceLabel, 14);
    page.drawText(invoiceLabel, { x: PAGE_WIDTH - MARGIN - invoiceLabelWidth, y: headerY, size: 14, font: bold, color: DARK });
    if (invoice.paid_at) {
        const dateWidth = font.widthOfTextAtSize(invoice.paid_at, 10);
        page.drawText(invoice.paid_at, { x: PAGE_WIDTH - MARGIN - dateWidth, y: headerY - 18, size: 10, font, color: GREY });
    }

    y -= 50;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) });
    y -= 30;

    draw('Billed to', { size: 10, color: GREY });
    y -= 16;
    draw(sanitizeForPdf(invoice.billed_to.company_name ?? '—', bold), { size: 12, f: bold });
    if (invoice.billed_to.address) {
        y -= 16;
        draw(sanitizeForPdf(invoice.billed_to.address, font), { size: 10, color: GREY });
    }

    y -= 30;
    draw('Description', { size: 10, color: GREY });
    y -= 16;
    draw(sanitizeForPdf(invoice.description, font), { size: 12 });

    y -= 40;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) });
    y -= 26;

    const rightAmount = (label, amount, { f = font, size = 11 } = {}) => {
        draw(label, { size, f });
        const text = formatInr(amount);
        const width = f.widthOfTextAtSize(text, size);
        page.drawText(text, { x: PAGE_WIDTH - MARGIN - width, y, size, font: f, color: DARK });
    };

    rightAmount('Membership', invoice.base_amount);
    y -= 22;
    rightAmount(`GST${invoice.gst_percent_applied !== null ? ` (${invoice.gst_percent_applied}%)` : ''}`, invoice.gst_amount);
    y -= 18;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) });
    y -= 20;
    rightAmount('Total paid', invoice.total_amount, { f: bold, size: 13 });

    return Buffer.from(await pdfDoc.save());
};

module.exports = { generateInvoicePdf };
