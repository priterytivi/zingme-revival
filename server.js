// Server thay thế Zing Me (Node.js, không cần npm install)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const IP = '103.69.188.234', PORT = 80, BASE = 'http://' + IP;
process.chdir(__dirname);
fs.mkdirSync('uploads', { recursive: true });
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const db = read('db.json', null) || { users: read('users.json', []), feeds: read('feeds.json', []), comments: {}, threads: [], blogs: [], photos: [], chats: [], notes: [], seq: 5000 };
// Bổ sung các trường còn thiếu trong dữ liệu cũ (nếu không trang chủ sẽ trống hoặc lỗi)
for (const k of ['users', 'feeds', 'threads', 'blogs', 'photos', 'chats', 'notes']) db[k] = db[k] || [];
db.comments = db.comments || {};
db.seq = db.seq || 5000;
let maxUid = db.users.reduce((a, u) => Math.max(a, Number(u.uid) || 0), 1000);
for (const u of db.users) {
  u.uid = String(u.uid || ++maxUid);
  u.name = String(u.name || u.username || 'user' + u.uid);
  u.skey = u.skey || crypto.randomBytes(24).toString('hex');
}
for (const f of db.feeds) { f.msg = String(f.msg || ''); f.oth = f.oth || []; }
const save = () => fs.writeFileSync('db.json', JSON.stringify(db));
const now = () => Math.floor(Date.now() / 1000), nextId = () => ++db.seq;
const apps = read('apps.json', []);           // [{appid,aname,iurl,aurl,apmain,amain}]
const byId = id => db.users.find(u => u.uid === String(id));
const DEFAULT_STATUS = 'Đang dùng Zing Me';
const card = u => u ? { status: u.status || DEFAULT_STATUS, stt: u.status || DEFAULT_STATUS, statusMessage: u.status || DEFAULT_STATUS, uid: u.uid, userid: u.uid, urn: u.name, dpn: u.name, displayname: u.name, avt: u.avt || '', avatar: u.avt || '', tinyurl: u.avt || '', idle: false } : {};
const name = id => (byId(id) || {}).name || '';
const arr = (u, k) => (u[k] = u[k] || []);
const isFriend = (a, b) => !!a && !!b && arr(a, 'friends').includes(b.uid);
const friendsOf = u => u ? arr(u, 'friends').map(byId).filter(Boolean).map(card) : [];
function befriend(a, b) {
  if (!isFriend(a, b)) a.friends.push(b.uid);
  if (!isFriend(b, a)) b.friends.push(a.uid);
  a.requests = arr(a, 'requests').filter(x => x !== b.uid);
  b.requests = arr(b, 'requests').filter(x => x !== a.uid);
}
const note = (uid, body) => db.notes.unshift({ uid: String(uid), body, appId: '0', tim: String(now()), unread: true });

function post(u, msg, owner) {
  const id = String(nextId());
  db.feeds.unshift({ uid: owner || u.uid, urn: u.name, dpn: u.name, avt: '', aid: u.uid, fui: u.uid, fdn: u.name, fei: id, aci: '1',
    ojid: id, msg, toc: '0', lik: '0', iak: '0', isl: '0', ctd: String(now()), tvb: '0', oth: [] });
  return db.feeds[0];
}
function addComment(u, key, text) {
  const c = { cid: String(nextId()), oid: key, fid: key, uid: u.uid, fdn: u.name, tdn: '', con: text, sck: '', avt: '', tim: String(now()), tvb: '0' };
  (db.comments[key] = db.comments[key] || []).push(c);
  return c;
}
const list = (items, q) => {
  const n = Number(q.get('records') || q.get('count')) || 20, p = Math.max(Number(q.get('page')) || 1, 1);
  const part = items.slice((p - 1) * n, p * n);
  return { error_code: 0, data: { list: part, tot: items.length }, Data: part };
};
const ok = data => ({ error_code: 0, data });
const profile = (u, viewer) => ok({ profile: { ...card(u), eml: '', ged: 0, cit: '', dob: '', fin: '0', lan: '', prt: '', stt: u ? u.status || DEFAULT_STATUS : '', ifr: !u || u === viewer || isFriend(u, viewer) ? '1' : '0', contact: '', mob: '', yid: '' } });

function handle(q, file, base) {
  // chat và tin nhắn không phải lúc nào cũng dùng tham số tên "method"
  const m = q.get('method') || [...q.values()].find(v => /^(message\.\w+|getNew|getOnlineFriend|sendMessage|toggleOnOf)$/.test(v)) || '';
  const g = k => (q.get(k) || '').slice(0, 5000);

  if (/^User\.(do)?(secure)?(login|register|signup)$/i.test(m)) {
    const n = (g('username') || g('user') || g('account')).trim().toLowerCase(), pw = g('password') || g('pass') || g('pwd');
    if (!n || n.length > 50 || !pw) return { error_code: 1 };
    let u = db.users.find(x => x.name.toLowerCase() === n);
    if (!u) {
      if (db.users.length >= 500) return { error_code: 1 };
      u = { uid: String(db.users.reduce((a, x) => Math.max(a, Number(x.uid)), 1000) + 1), name: n, password: pw, skey: crypto.randomBytes(24).toString('hex') };
      db.users.push(u); post(u, 'Mình vừa tham gia Zing Me!'); save();
      console.log('Tạo tài khoản mới:', JSON.stringify(n));
    }
    return pw === u.password ? ok({ ...card(u), skey: u.skey, session_key: u.skey, sessionKey: u.skey }) : { error_code: 1 };
  }
  if (m === 'app.getinfo') return ok({ wapp: apps, tip: [], ver: '0', force_ver: '0', url: '', clg: '' });
  if (m === 'User.getBlockInfo') return profile(byId(g('ownerId')) || byId(g('viewerId')), byId(g('viewerId')));

  const values = new Set(q.values());
  const u = db.users.find(x => values.has(x.skey));
  // chỉ ĐỌC bảng tin: cho phép cả khi app không gửi khóa phiên
  if (/^Feed\.get(?!Detail)/i.test(m)) {
    if (!u) console.log('  !! Đọc bảng tin không có khóa phiên:', m);
    const owner = g('ownerId') || (u && u.uid);
    return list(/profile/i.test(m) && owner ? db.feeds.filter(f => f.uid === owner) : db.feeds, q);
  }
  if (!u) {                                               // không trả mã lỗi để app khỏi tự đăng xuất
    console.log('  !! Chưa đăng nhập / sai phiên:', m, '| tham số:', [...q.keys()].join(','));
    return { error_code: 0, data: null };
  }

  // ---- Chat
  if (m === 'chat.getSignature') return ok({ timestamp: now(), sign: u.skey, notificationSign: u.skey, userId: u.uid, server: base });
  if (m === 'getOnlineFriend') return ok(db.users.filter(x => x !== u).map(card));   // chat: hiện mọi tài khoản
  if (m === 'getNew') {
    const mine = db.chats.filter(c => c.to === u.uid && !c.seen);
    mine.forEach(c => c.seen = true); if (mine.length) save();
    return ok(mine);
  }
  if (m === 'sendMessage') {
    db.chats.push({ id: nextId(), fromU: u.uid, fromD: u.name, to: g('receiverId'), msg: g('message'), time: now() });
    db.chats = db.chats.slice(-1000); save(); return ok([]);
  }
  if (m === 'toggleOnOf') return ok([]);

  // ---- Tin nhắn
  if (m.startsWith('message.')) {
    const mine = db.threads.filter(t => t.from === u.uid || t.to === u.uid);
    const find = () => mine.find(t => String(t.id) === g('threadId'));
    const row = t => { const last = t.messages[t.messages.length - 1]; return { threadId: t.id, title: t.title, shortContent: last.content.slice(0, 60), time: last.time,
      senderId: Number(t.from), receiverId: Number(t.to), read: !t.unread.includes(u.uid), total: t.messages.length, reply: t.messages.length > 1 }; };
    const add = (t, text) => { t.messages.push({ messageId: nextId(), senderId: Number(u.uid), content: text, time: now() });
      const other = t.from === u.uid ? t.to : t.from; t.unread = [other]; note(other, u.name + ' đã gửi tin nhắn cho bạn'); };
    if (m === 'message.getInbox') return ok(mine.filter(t => t.to === u.uid || t.messages.length > 1).reverse().map(row));
    if (m === 'message.getSent') return ok(mine.filter(t => t.from === u.uid).reverse().map(row));
    if (m === 'message.getTotalUnread') return ok(mine.filter(t => t.unread.includes(u.uid)).length);
    if (m === 'message.viewthread') { const t = find(); if (t) { t.unread = t.unread.filter(x => x !== u.uid); save(); } return ok({ messages: t ? t.messages : [] }); }
    if (m === 'message.reply') { const t = find(); if (t) { add(t, g('message')); save(); } return ok(1); }
    if (m === 'message.send') {
      for (const to of g('receiverIds').split(',').filter(byId)) {
        const t = { id: nextId(), from: u.uid, to, title: g('title'), messages: [], unread: [] };
        add(t, g('message')); db.threads.push(t);
      }
      save(); return ok(1);
    }
    if (/remove/.test(m)) { const ids = g('threadIds').split(','); db.threads = db.threads.filter(t => !(mine.includes(t) && ids.includes(String(t.id)))); save(); }
    return ok(1);
  }

  // ---- Trạng thái (lưu lại để danh sách chat và hồ sơ hiện bản mới nhất)
  if (/status/i.test(m) && /(update|set|change)/i.test(m)) {
    const text = (g('status') || g('statusMessage') || g('message') || g('content')).trim();
    u.status = text; if (text) post(u, text); save();
    return ok({ status: text || DEFAULT_STATUS, list: db.feeds.slice(0, 1) });
  }

  // ---- Bạn bè, tìm kiếm
  // lấy uid người kia từ bất kỳ tham số nào (tên tham số mỗi màn hình một khác)
  const targets = [...q].filter(([k]) => !/^(method|viewerId|session_key|sign|page|count|records)$/i.test(k))
    .flatMap(([, v]) => v.split(',')).map(byId).filter(x => x && x !== u);
  const person = x => ({ ...card(x), ifr: isFriend(u, x) ? '1' : '0' });
  if (m === 'Friend.getList' || m === 'Friend.getListInterest') return list(friendsOf(byId(g('ownerId')) || u), q);
  if (/^Friend\..*(suggest|recommend|know)/i.test(m)) return list(db.users.filter(x => x !== u && !isFriend(u, x)).map(person), q);
  if (/^Friend\.get.*Request/i.test(m)) return list(arr(u, 'requests').map(byId).filter(Boolean).map(person), q);
  if (/^Friend\.(accept|approve|confirm)/i.test(m)) { targets.filter(x => arr(u, 'requests').includes(x.uid)).forEach(x => { befriend(u, x); note(x.uid, u.name + ' đã đồng ý kết bạn'); }); save(); return ok(1); }
  if (/^Friend\.(reject|deny|ignore|decline|cancel)/i.test(m)) { u.requests = arr(u, 'requests').filter(id => !targets.some(x => x.uid === id)); save(); return ok(1); }
  if (/^Friend\.(add|send|invite)/i.test(m)) {
    for (const x of targets) {
      if (arr(u, 'requests').includes(x.uid)) befriend(u, x);        // người kia đã mời mình trước
      else if (!isFriend(u, x) && !arr(x, 'requests').includes(u.uid)) { x.requests.push(u.uid); note(x.uid, u.name + ' muốn kết bạn với bạn'); }
    }
    save(); return ok(1);
  }
  if (/^Friend\.(remove|delete|unfriend)/i.test(m)) {
    for (const x of targets) { u.friends = arr(u, 'friends').filter(id => id !== x.uid); x.friends = arr(x, 'friends').filter(id => id !== u.uid); }
    save(); return ok(true);
  }
  if (m === 'User.search' || m === 'User.searchKnowledge') {
    const t = (g('textSearch') || g('fullname')).toLowerCase();
    return list(db.users.filter(x => x !== u && x.name.toLowerCase().includes(t)).map(person), q);
  }

  // ---- Bảng tin, cá nhân, bình luận
  if (m === 'User.commentWall') { post(u, g('message'), g('uidTo')); note(g('uidTo'), u.name + ' viết lên tường nhà bạn'); save(); return ok({ list: db.feeds.slice(0, 1) }); }
  if (m === 'Feed.getDetail') {
    const c = db.comments['f' + g('feedId')] || [];
    return ok({ feed: db.feeds.find(f => f.fei === g('feedId')) || {}, like: { tot: 0 }, comm: { tot: c.length, lid: 0, list: c } });
  }
  if (m === 'Feed.delete') { db.feeds = db.feeds.filter(f => !(f.fei === g('feedId') && (f.aid === u.uid || f.uid === u.uid))); save(); return ok(true); }
  const key = /^(Feed\.Comment|Comment\.getlist)$/.test(m) ? 'f' + g('feedId') : /^PhotoComment/.test(m) ? 'p' + g('photoId')
    : /^AlbumComment/.test(m) ? 'a' + g('albumId') : 'b' + g('blogId');
  if (m === 'Feed.Comment') { const c = addComment(u, key, g('message')); const f = db.feeds.find(x => x.fei === g('feedId')); if (f && f.aid !== u.uid) note(f.aid, u.name + ' đã bình luận bài của bạn'); save(); return ok(c); }
  if (/Comment\.add$/.test(m)) { addComment(u, key, g('content')); save(); return ok(1); }
  if (/Comment\.get[Ll]ist$/.test(m)) return /^Comment/.test(m) ? ok(db.comments[key] || []) : list(db.comments[key] || [], q);
  if (/Comment\.[Dd]elete$/.test(m)) {
    for (const k in db.comments) db.comments[k] = db.comments[k].filter(c => !(c.cid === g('commentId') && c.uid === u.uid));
    save(); return ok(1);
  }

  // ---- Photo (mỗi người một album)
  const owner = g('userId') || u.uid, photos = db.photos.filter(p => p.owner === owner);
  const album = { id: owner, name: 'Ảnh của ' + name(owner), thumbnail_url: photos[0] ? photos[0].url : '', totalimages: String(photos.length), total_cmt: '0', create_date: String(now()) };
  if (m === 'Album.getList') return list([album], q);
  if (m === 'Album.getDetail') return ok(album);
  if (m === 'Photo.getList' || m === 'Photo.getListByPhoto') return list(photos, q);
  if (m === 'Photo.getDetail') return ok(db.photos.find(p => p.id === g('photoId')) || {});
  if (file || /(upload|addPhoto)/i.test(m)) {
    if (!file) return { error_code: 1 };
    const id = String(nextId()), fn = id + '.' + imageType(file), url = base + '/uploads/' + fn, to = g('uidTo') || u.uid;
    fs.writeFileSync(path.join('uploads', fn), file);
    const p = { id, owner: u.uid, album_id: u.uid, url, thumbnail: url, name: fn, description: g('description'), total_comment: '0', total_cmt: '0' };
    db.photos.unshift(p); if (/avatar/i.test(m)) u.avt = url; const feed = post(u, 'Đã tải lên một ảnh: ' + p.description, to);
    feed.att = JSON.stringify({ nam: fn, cap: '', des: p.description, href: url, med: [{ href: url, src: url }] });
    save();
    return ok({ ...p, photoId: id, list: [feed] });
  }

  // ---- Blog (mỗi trạng thái dài hơn 100 ký tự cũng là một bài blog)
  const blogs = db.blogs.concat(db.feeds.filter(f => f.msg.length > 100).map(f => ({ bid: f.fei, uid: f.aid, tit: f.msg.slice(0, 40), con: f.msg, time: f.ctd })))
    .filter(b => !b.uid || b.uid === owner).map(b => ({ dpn: name(b.uid) || 'Zing Me', sco: '0', tim: b.time, total_cmt: '0', tvb: '0', ...b }));
  if (m === 'Blog.getList') return list(blogs, q);
  if (m === 'Blog.getDetail') { const b = blogs.filter(x => String(x.bid) === g('blogId')); return { error_code: 0, data: { ...(b[0] || {}), list: b }, Data: b }; }

  // ---- Thông báo
  const notes = db.notes.filter(n => n.uid === u.uid);
  if (m === 'Notification.getUnread') return ok(notes.filter(n => n.unread).length);
  if (m === 'Notification.getList') { notes.forEach(n => n.unread = false); save(); return ok(notes.slice(0, 30)); }
  console.log('  !! API chưa hỗ trợ:', m);
  return { ...ok({ list: [] }), Data: [] };
}

// Trang Tử vi (nội dung giải trí, đổi theo ngày). Chỉ dùng CSS đơn giản để chạy trên Android cũ.
function tuvi(sign) {
  const S = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
  const A = ['Chuột', 'Trâu', 'Hổ', 'Mèo', 'Rồng', 'Rắn', 'Ngựa', 'Dê', 'Khỉ', 'Gà', 'Chó', 'Heo'];
  const T = {
    'Công việc': ['Công việc thuận lợi, hãy mạnh dạn đề xuất ý tưởng.', 'Làm từng việc một sẽ hiệu quả hơn.', 'Có người sẵn sàng giúp nếu bạn mở lời.', 'Nên kiểm tra kỹ trước khi nộp bài hay gửi việc.'],
    'Tình cảm': ['Chuyện tình cảm có tín hiệu vui.', 'Một người bạn cũ có thể liên lạc.', 'Lắng nghe nhiều hơn sẽ tránh được hiểu lầm.', 'Một lời hỏi thăm làm ai đó rất vui.'],
    'Tài lộc': ['Nên cẩn thận chi tiêu.', 'Có thể có niềm vui nhỏ về tiền bạc.', 'Đừng vội mua món đồ chưa cần.', 'Tiết kiệm hôm nay, thoải mái ngày mai.'],
    'Sức khỏe': ['Dành thời gian nghỉ ngơi sẽ tốt cho bạn.', 'Nhớ uống đủ nước.', 'Đi bộ một chút cho tinh thần sảng khoái.', 'Hạn chế thức khuya.'] };
  const C = ['Đỏ', 'Vàng', 'Xanh lá', 'Xanh dương', 'Trắng', 'Hồng', 'Tím'];
  const i = sign !== null && S[sign] ? Number(sign) : -1, day = Math.floor((Date.now() + 7 * 3600e3) / 864e5);
  const d = new Date(day * 864e5);
  let body = '';
  if (i >= 0) {
    body = '<div class="box"><div class="name">Tuổi ' + S[i] + ' <span>(' + A[i] + ')</span></div>'
      + '<div class="small">Năm sinh: ' + [1984, 1996, 2008].map(y => y + i).join(', ') + '</div>'
      + '<div class="star">' + '★★★★★☆☆'.slice(5 - (3 + (day + i) % 3), 10 - (3 + (day + i) % 3)) + '</div></div>'
      + Object.keys(T).map((k, n) => '<div class="box"><b>' + k + '</b><br>' + T[k][(day + i * 3 + n) % 4] + '</div>').join('')
      + '<div class="box">Màu may mắn: <b>' + C[(day + i) % 7] + '</b><br>Số may mắn: <b>' + ((day * 7 + i * 13) % 99 + 1) + '</b></div>';
  }
  let grid = '<table>';
  for (let k = 0; k < 12; k++) grid += (k % 3 ? '' : '<tr>') + '<td><a href="/tuvi?t=' + k + '"' + (k === i ? ' class="on"' : '') + '><b>' + S[k] + '</b><br>' + A[k] + '</a></td>' + (k % 3 === 2 ? '</tr>' : '');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><style>'
    + 'body{margin:0;font:14px sans-serif;background:#e8f1fb;color:#234}'
    + '.top{background:#1672c4;background:-webkit-gradient(linear,left top,left bottom,from(#2a93e0),to(#0d5ba6));color:#fff;text-align:center;padding:10px;font-size:18px;font-weight:bold}'
    + '.box{background:#fff;margin:8px;padding:10px;border:1px solid #c5d8ee;border-radius:8px;line-height:1.5}'
    + '.name{font-size:20px;font-weight:bold;color:#0d5ba6}.name span,.small{font-size:12px;color:#678;font-weight:normal}.star{color:#f5a300;font-size:20px}'
    + 'table{width:100%;border-spacing:6px;table-layout:fixed}a{display:block;text-align:center;padding:9px 0;background:#fff;border:1px solid #b7cfea;border-radius:8px;color:#345;text-decoration:none;font-size:12px}a b{font-size:16px;color:#0d5ba6}'
    + 'a.on{background:#ffe9a8;border-color:#e5b53a}</style></head><body><div class="top">Tử vi ngày ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '</div>'
    + (body || '<div class="box">Chọn tuổi của bạn để xem hôm nay thế nào.</div>') + grid + '</table></body></html>';
}

function imageType(b) {
  if (!b || b.length < 8) return '';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.slice(1, 4).toString() === 'PNG') return 'png';
  if (b.slice(0, 4).toString() === 'GIF8') return 'gif';
  return '';
}

function multipart(buf, type, q) {
  const b = (type.match(/boundary=\"?([^\";]+)/) || [])[1];
  if (!b) return null;
  let file = null;
  for (const part of buf.toString('latin1').split('--' + b)) {
    const i = part.indexOf('\r\n\r\n'); if (i < 0) continue;
    const head = part.slice(0, i), val = Buffer.from(part.slice(i + 4).replace(/\r\n$/, ''), 'latin1');
    if (imageType(val)) file = val;                 // nhận ảnh dù app không ghi tên file
    else if (!/filename=/.test(head)) { const n = head.match(/name=\"?([^\";\r\n]+)/); if (n) q.set(n[1], val.toString('utf8')); }
  }
  return file;
}

http.createServer((req, res) => {
  const chunks = []; let size = 0;
  req.on('data', d => { size += d.length; if (size > 2e7) return req.destroy(); chunks.push(d); });
  req.on('end', () => {
    let out;
    try {
      const i = req.url.indexOf('?'), p = i < 0 ? req.url : req.url.slice(0, i), q = new URLSearchParams(i < 0 ? '' : req.url.slice(i + 1));
      console.log(req.method, p, q.get('method') || '');
      const img = p.match(/\/uploads\/(\d+\.(jpg|png|gif))$/);
      if (img) {
        const f = path.join('uploads', img[1]);
        if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/' + (img[2] === 'jpg' ? 'jpeg' : img[2]) }); return res.end(fs.readFileSync(f));
      }
      if (/tuvi/.test(req.url)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(tuvi(q.get('t'))); }
      const raw = Buffer.concat(chunks), type = req.headers['content-type'] || '';
      let file = null;
      if (/multipart/.test(type)) file = multipart(raw, type, q);
      else if (imageType(raw)) file = raw;            // app gửi thẳng dữ liệu ảnh
      else for (const [k, v] of new URLSearchParams(raw.toString())) q.set(k, v);
      if (/\/notify/.test(p)) return setTimeout(() => reply(req, res, { error_code: 0, data: [] }), 25000);
      out = handle(q, file, req.headers.host ? 'http://' + req.headers.host : BASE);
      const hide = t => t.replace(/[0-9a-f]{48}/g, '<skey>');
      const params = [...q].map(([k, v]) => k + '=' + (/pass|pw/i.test(k) ? '***' : v.slice(0, 80))).join('&');
      fs.appendFileSync('app.log', hide(req.method + ' ' + p + ' ? ' + params + '\n  => ' + hide(JSON.stringify(out)).slice(0, 600)) + '\n');
    } catch (e) { console.error(e); out = { error_code: 1 }; }
    reply(req, res, out);
  });
}).on('error', e => { console.error('Không mở được cổng', PORT, e.code); process.exit(1); })
  .listen(PORT, () => console.log('API đang chạy ở cổng ' + PORT));

// Chỉ nén gzip khi phía app yêu cầu
function reply(req, res, out) {
  let body = Buffer.from(JSON.stringify(out));
  const head = { 'Content-Type': 'application/json; charset=utf-8' };
  if (/gzip/.test(req.headers['accept-encoding'] || '')) { body = zlib.gzipSync(body); head['Content-Encoding'] = 'gzip'; }
  head['Content-Length'] = body.length;
  res.writeHead(200, head); res.end(body);
}

// ----- DNS (tùy chọn, APK đã vá thì không cần): chỉ trả lời tên miền *.zing.vn (không chuyển tiếp, tránh bị lợi dụng)
const sock = require('dgram').createSocket('udp4');
sock.on('message', (m, r) => {
  if (m.length < 17 || m[2] & 0x80) return;
  let i = 12; const labels = [];
  while (i < m.length && m[i]) { labels.push(m.slice(i + 1, i + 1 + m[i]).toString()); i += m[i] + 1; }
  if (i + 5 > m.length || !/(^|\.)zing\.vn$/i.test(labels.join('.'))) return;
  const isA = m.readUInt16BE(i + 1) === 1;
  const head = Buffer.from([m[0], m[1], 0x81, 0x80, 0, 1, 0, isA ? 1 : 0, 0, 0, 0, 0]);
  const ans = isA ? Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, ...IP.split('.').map(Number)]) : Buffer.alloc(0);
  sock.send(Buffer.concat([head, m.slice(12, i + 5), ans]), r.port, r.address);
});
sock.on('error', e => console.log('Bỏ qua DNS (cổng 53):', e.code));
sock.bind(53, () => console.log('DNS đang chạy ở cổng 53'));
