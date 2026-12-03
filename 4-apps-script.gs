/**
 * A3group — Google Apps Script
 * وظيفته: يستقبل بيانات عميل من التطبيق، يعمل له فولدر على Drive،
 * ويحدّث ملف PDF اسمه «تقرير نهائي» فيه (فواتير + تحصيلات + مصاريف + الرصيد).
 *
 * التركيب:
 * 1) افتح script.google.com واعمل مشروع جديد باسم A3group Drive.
 * 2) الصق الملف ده كله.
 * 3) غيّر SECRET لرقم سري طويل من عندك (ونفس الرقم تحطه في إعدادات التطبيق).
 * 4) Deploy > New deployment > Web app:
 *      Execute as: Me
 *      Who has access: Anyone
 *    خد الـ Web app URL وحطه في التطبيق (شاشة الإعدادات > Google Drive).
 * 5) أول مرة هيطلب صلاحية على Drive — اقبلها.
 */

const SECRET = (PropertiesService.getScriptProperties().getProperty('SECRET') || 'CHANGE-ME-a-long-random-string');
const ROOT_FOLDER_NAME = 'A3group — عملاء';   // الفولدر الرئيسي اللي هيتعمل جوه درايفك

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.secret !== SECRET) return json({ ok: false, error: 'bad secret' });
    const c = body.customer;
    if (!c || !c.id) return json({ ok: false, error: 'no customer' });

    const root = getOrCreateFolder(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
    const folder = getOrCreateFolder(root, safeName(c.name) + ' — ' + c.id);

    const pdf = Utilities.newBlob(buildHtml(c), 'text/html', 'report.html').getAs('application/pdf')
      .setName('تقرير نهائي.pdf');
    saveOrReplace(folder, 'تقرير نهائي.pdf', pdf);

    const data = Utilities.newBlob(JSON.stringify(c, null, 1), 'application/json', 'بيانات العميل.json');
    saveOrReplace(folder, 'بيانات العميل.json', data);

    return json({ ok: true, folder: folder.getUrl(), updated: new Date().toISOString() });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json({ ok: true, service: 'A3group drive', time: new Date().toISOString() });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function safeName(s) {
  return String(s || 'عميل').replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 60);
}

function getOrCreateFolder(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function saveOrReplace(folder, name, blob) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) { const f = it.next(); f.setContent(blob.getBytes()); return f; }
  return folder.createFile(blob);
}

function money(n) {
  n = Math.round(Number(n) || 0);
  return n.toLocaleString('en-US');
}

function buildHtml(c) {
  const sales = c.sales || [], pays = c.payments || c.collections || [], exps = c.expenses || [];
  const totSales = sales.reduce((a, s) => a + (Number(s.total) || 0), 0);
  const totPays = pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const totExp = exps.reduce((a, x) => a + (Number(x.amount) || 0), 0);

  const salesRows = sales.map(s =>
    '<tr><td>' + s.no + '</td><td>' + s.date + '</td><td>' + (s.partner || '') + '</td>' +
    '<td>' + (s.items || []).map(i => i.name + ' × ' + i.qty + ' × ' + money(i.price)).join('<br>') + '</td>' +
    '<td>' + money(s.total) + '</td></tr>').join('');

  const payRows = pays.map(p =>
    '<tr><td>' + p.date + '</td><td>' + money(p.amount) + '</td><td>' + (p.note || '') + '</td></tr>').join('');

  const expRows = exps.map(x =>
    '<tr><td>' + x.date + '</td><td>' + (x.kind || '') + '</td><td>' + money(x.amount) + '</td></tr>').join('');

  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,Tahoma,sans-serif;color:#17261f;font-size:11pt}' +
    'h1{color:#0b5b46;font-size:20pt;margin:0 0 2mm}h2{color:#0b5b46;font-size:13pt;border-bottom:1px solid #0b5b46;margin:6mm 0 2mm}' +
    'table{width:100%;border-collapse:collapse;font-size:10pt}td,th{border:1px solid #cfd9d4;padding:2mm;text-align:right}' +
    'th{background:#e5f3ec}.tot{background:#f4f8f6;font-weight:bold}.k{color:#0b5b46;font-weight:bold}' +
    '</style></head><body>' +
    '<h1>' + (c.company || 'A3group') + ' — تقرير نهائي</h1>' +
    '<div>العميل: <span class="k">' + (c.name || '') + '</span>' +
    (c.phone ? ' • تليفون: ' + c.phone : '') +
    (c.owner ? ' • الشريك: ' + c.owner : '') + '</div>' +
    '<div>تاريخ التحديث: ' + new Date().toLocaleString('ar-EG') + '</div>' +
    '<h2>الملخص</h2><table>' +
    '<tr><th>إجمالي الفواتير</th><th>إجمالي التحصيل</th><th>المصاريف (على الشريك)</th><th>الباقي على العميل</th></tr>' +
    '<tr><td>' + money(totSales) + ' ج</td><td>' + money(totPays) + ' ج</td><td>' + money(totExp) + ' ج</td>' +
    '<td class="k">' + money(c.balance) + ' ج</td></tr></table>' +
    '<h2>الفواتير (' + sales.length + ')</h2><table><tr><th>رقم</th><th>التاريخ</th><th>الشريك</th><th>الأصناف</th><th>الإجمالي</th></tr>' +
    (salesRows || '<tr><td colspan="5">مفيش فواتير</td></tr>') + '</table>' +
    '<h2>التحصيلات (' + pays.length + ')</h2><table><tr><th>التاريخ</th><th>المبلغ</th><th>البيان</th></tr>' +
    (payRows || '<tr><td colspan="3">مفيش تحصيلات</td></tr>') + '</table>' +
    '<h2>المصاريف المرتبطة بالشريك (' + exps.length + ')</h2><table><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th></tr>' +
    (expRows || '<tr><td colspan="3">مفيش مصاريف</td></tr>') + '</table>' +
    '<p style="font-size:9pt;color:#55645e">الملف ده بيتحدّث تلقائيًا من تطبيق A3group مع كل فاتورة أو تحصيل. نسخة تجريبية.</p>' +
    '</body></html>';
}
