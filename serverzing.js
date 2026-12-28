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
db.dead = db.dead || [];
db.maxUid = Math.max(db.maxUid || 0, maxUid);
const hash = (n, pw) => crypto.createHash('sha256').update(n.toLowerCase() + '\n' + pw).digest('hex');
let clientIp = '';
const seen = {};                                  // lần đăng nhập đúng gần nhất, theo nơi (app / web)
const mark = (u, where) => { seen[where + u.uid] = { ip: clientIp, t: Date.now() }; };
const recent = (u, where) => { const x = seen[where + u.uid]; return !!x && x.ip === clientIp && Date.now() - x.t < 6e5; };
const forms = p => [p, ...['md5', 'sha1', 'sha256'].map(a => crypto.createHash(a).update(p).digest('hex')), Buffer.from(p).toString('base64')];
const samePw = (a, b) => !!a && !!b && (forms(a).some(x => x === b || x === b.toLowerCase()) || forms(b).some(x => x === a || x === a.toLowerCase()));
const isDead = (n, pw) => forms(pw).some(p => db.dead.includes(hash(n, p)));
const pwKind = p => /^[0-9a-f]+$/i.test(p) && [32, 40, 64].includes(p.length) ? 'mã băm ' + p.length + ' ký tự' : 'chuỗi ' + p.length + ' ký tự';
for (const u of db.users) if (u.dname) { (u.oldNames = u.oldNames || []).push(u.name); u.name = u.dname; delete u.dname; }
const save = () => fs.writeFileSync('db.json', JSON.stringify(db));
const now = () => Math.floor(Date.now() / 1000), nextId = () => ++db.seq;
const apps = read('apps.json', []);           // [{appid,aname,iurl,aurl,apmain,amain}]
const byId = id => db.users.find(u => u.uid === String(id));
const DEFAULT_STATUS = 'Đang dùng Zing Me';
const shown = u => (u.info && u.info.hoten) || u.name;
const taken = (n, me) => db.users.some(x => x !== me && [x.name, ...(x.oldNames || [])].some(v => v.toLowerCase() === n.toLowerCase()));
const intro = u => u.intro || u.status || DEFAULT_STATUS;
const card = u => {
  if (!u) return {};
  const id = u.uid, nm = shown(u), pic = u.avt || '', st = intro(u);
  return { uid: id, userid: id, userId: id, user_id: id, id, urn: u.name, uname: u.name, username: u.name, userName: u.name,
    dpn: nm, displayname: nm, displayName: nm, dname: nm, name: nm, fullname: nm, fullName: nm, fdn: nm,
    avt: pic, avatar: pic, tinyurl: pic, avatarUrl: pic, thumbnail: pic, status: st, stt: st, statusMessage: st, idle: false };
};
const name = id => { const u = byId(id); return u ? shown(u) : ''; };
// bình luận luôn hiện tên và avatar mới nhất
const cm = (c, viewer) => {
  const a = byId(c.uid), l = (db.votes && db.votes['c' + c.cid]) || [], nm = a ? shown(a) : c.fdn, pic = a ? a.avt || '' : '';
  return { ...c, id: c.cid, cmid: c.cid, commentId: c.cid, userid: c.uid, userId: c.uid, fdn: nm, dpn: nm, displayname: nm, name: nm,
    avt: pic, avatar: pic, tinyurl: pic, content: c.con, message: c.con, time: c.tim,
    lik: String(l.length), iak: '1', isl: viewer && l.includes(viewer.uid) ? '1' : '0' };
};
// ảnh cũ: bỏ tên tệp kiểu 3667.jpg
const FILE_NAME = /^\d+\.(jpg|png|gif)$/;
for (const p of db.photos) if (FILE_NAME.test(p.name)) p.name = p.description || 'Ảnh';
for (const f of db.feeds) if (f.att) try { const a = JSON.parse(f.att); if (FILE_NAME.test(a.nam)) { a.nam = a.des || 'Ảnh'; f.att = JSON.stringify(a); } } catch (e) {}
const arr = (u, k) => (u[k] = u[k] || []);
const isFriend = (a, b) => !!a && !!b && arr(a, 'friends').includes(b.uid);
const friendsOf = u => u ? arr(u, 'friends').map(byId).filter(Boolean).map(card) : [];
function befriend(a, b) {
  if (!isFriend(a, b)) a.friends.push(b.uid);
  if (!isFriend(b, a)) b.friends.push(a.uid);
  a.requests = arr(a, 'requests').filter(x => x !== b.uid);
  b.requests = arr(b, 'requests').filter(x => x !== a.uid);
}
db.votes = db.votes || {};
// app ẩn nút bình luận nếu toc đúng bằng "0"; dùng số 0 toàn chiều rộng (vẫn đọc được thành số 0)
function view(f, u) {
  if (!f || !f.fei) return f;
  const c = (db.comments['f' + f.fei] || []).length, l = db.votes[f.fei] || [];
  const a = byId(f.aid), who = a ? { urn: a.name, dpn: shown(a), fdn: shown(a), avt: a.avt || '' } : {};
  return { ...f, ...who, toc: c ? String(c) : '\uFF10', lik: String(l.length), iak: '1', isl: u && l.includes(u.uid) ? '1' : '0' };
}
const views = (items, u) => items.map(f => view(f, u));
const note = (uid, body) => db.notes.unshift({ uid: String(uid), body, appId: '0', tim: String(now()), unread: true });

function post(u, msg, owner) {
  const id = String(nextId());
  db.feeds.unshift({ uid: owner || u.uid, urn: u.name, dpn: u.name, avt: '', aid: u.uid, fui: u.uid, fdn: u.name, fei: id, aci: '1',
    ojid: id, msg, toc: '0', lik: '0', iak: '0', isl: '0', ctd: String(now()), tvb: '0', oth: [] });
  return db.feeds[0];
}
function addBlog(u, tit, con) {
  const b = { bid: String(nextId()), uid: u.uid, tit: tit || con.slice(0, 40), con: con || tit, time: String(now()) };
  db.blogs.unshift(b); post(u, 'Đã đăng blog: ' + b.tit.slice(0, 60));
  return b;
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
const profile = (u, viewer) => {
  const i = (u && u.info) || {}, close = !u || u === viewer || isFriend(u, viewer);   // email, số điện thoại: chỉ mình và bạn bè
  const eml = close ? i.email || '' : '', mob = close ? i.sdt || '' : '';
  return ok({ profile: { ...card(u), eml, ged: i.gioitinh === '1' ? 'Nam' : i.gioitinh === '2' ? 'Nữ' : 'Không công khai', cit: i.thanhpho || '', dob: i.ngaysinh || '', fin: '0', lan: '', prt: '', stt: u ? intro(u) : '', ifr: close ? '1' : '0', mob, yid: '' }, contact: close ? { mob, yid: '' } : '0' });
};

function handle254(q, p, base) {
  const m = q.get('method') || '';
  if (m !== 'user_dologinmobilemapping') { console.log('  !! Bản 2.5.4, chưa hỗ trợ:', p, m); return { error_code: 0, data: {} }; }
  const login = new URLSearchParams({ method: 'User.doSecureLogin', username: q.get('username') || '', password: q.get('password') || '' });
  const r = handle(login, null, base);
  if (r.error_code) return { error_code: 1, data: {} };
  const d = r.data;
  return ok({ uid: d.uid, skey: d.skey, session_key: d.skey, urn: d.urn, acn: d.urn, dpn: d.dpn, avatar: d.avt, mobile: { priphone: '', phones: [] } });
}

const interests = u => u.interests || db.users.filter(x => x !== u).map(x => x.uid);
function handle(q, file, base) {
  // chat và tin nhắn không phải lúc nào cũng dùng tham số tên "method"
  const m = q.get('method') || [...q.values()].find(v => /^(message\.\w+|getNew|getOnlineFriend|sendMessage|toggleOnOf)$/.test(v)) || '';
  const g = k => (q.get(k) || '').slice(0, 5000);

  if (/^User\.(do)?(secure)?(login|register|signup)$/i.test(m)) {
    const n = (g('username') || g('user') || g('account')).trim().toLowerCase(), pw = g('password') || g('pass') || g('pwd');
    if (!n || n.length > 50 || !pw) return { error_code: 1 };
    if (/register|signup/i.test(m)) return { error_code: 1 };       // chỉ đăng ký tại trang /register
    const u = db.users.find(x => x.name.toLowerCase() === n)
      || db.users.find(x => x.info && x.info.hoten && x.info.hoten.toLowerCase() === n && samePw(x.password, pw));
    if (!u) { console.log('Không có tài khoản:', JSON.stringify(n)); return { error_code: 1 }; }
    let pass = samePw(u.password, pw) || samePw(u.web, pw);
    // chưa ghép với app: nhận chuỗi app gửi nếu vừa đăng nhập trang web từ cùng địa chỉ mạng
    if (!pass && !u.password && recent(u, 'web')) pass = true;
    if (pass && !u.password) { u.password = pw; save(); console.log('Đã ghép mật khẩu app cho', JSON.stringify(u.name)); }
    if (pass) mark(u, 'app');
    console.log(pass ? 'Đăng nhập thành công:' : 'SAI MẬT KHẨU:', JSON.stringify(n));
    return pass ? ok({ ...card(u), skey: u.skey, session_key: u.skey, sessionKey: u.skey }) : { error_code: 1 };
  }
  if (m === 'app.getinfo') {
    const me = db.users.find(x => x.skey === g('session_key')), k = me ? '&k=' + me.skey : '';
    const item = (appid, aname, act, icon) => ({ appid, aname, iurl: base + '/icons/' + icon + '.png?v=2', aurl: base + '/taikhoan?noheader' + act + k, apmain: '', amain: '' });
    return ok({ wapp: apps.concat(item('2', 'Tài khoản', '', 'taikhoan'), ...Object.entries(ACTIONS).map(([a, t], n) => item(String(3 + n), t, '&a=' + a, a))), tip: [], ver: '0', force_ver: '0', url: '', clg: '' });
  }
  if (m === 'User.getBlockInfo') return profile(byId(g('ownerId')) || byId(g('viewerId')), byId(g('viewerId')));

  if (m === 'Friend.getListInterest') {
    const me = byId(g('userid') || g('userId')) || db.users.find(x => x.skey === g('session_key'));
    return list(me ? interests(me).map(byId).filter(Boolean).map(card) : [], q);
  }
  const values = new Set(q.values());
  let u = db.users.find(x => values.has(x.skey));
  const likers = id => (db.votes[id] || []).map(byId).filter(Boolean).map(card);
  if (m === 'Vote.getVotePaging') {
    const n = Number(g('records')) || 50, p = Math.max(Number(g('page')) || 1, 1);
    return ok(likers(g('feedId')).slice((p - 1) * n, p * n));
  }
  if (/(vote|like)/i.test(m) && !/do(un)?(vote|like)/i.test(m)) {
    const id = [...q.values()].map(v => db.votes[v] ? v : db.votes['c' + v] ? 'c' + v : '').find(Boolean);
    console.log('  Danh sách người thích:', m, '| bài', id, '| tham số:', [...q.keys()].join(','));
    return list(likers(id), q);
  }
  if (!u && /^((Album|Photo|PhotoComment|AlbumComment|Comment|Friend)\.get(?!FriendRequests)|Feed\.getDetail$)/.test(m))
    u = byId(g('viewerId') || g('userId') || g('userid') || g('ownerId')) || { uid: '', name: '' };
  // chỉ ĐỌC bảng tin: cho phép cả khi app không gửi khóa phiên
  if (/^Feed\.get(?!Detail)/i.test(m)) {
    if (!u) console.log('  !! Đọc bảng tin không có khóa phiên:', m);
    const owner = g('ownerId') || (u && u.uid);
    return list(views(/profile/i.test(m) && owner ? db.feeds.filter(f => f.uid === owner) : db.feeds, u || byId(g('viewerId'))), q);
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

  // ---- Viết blog
  if (/blog/i.test(m) && !/comment|\.get/i.test(m)) {
    const bid = g('blogId') || g('bid'), old = db.blogs.find(b => String(b.bid) === bid && b.uid === u.uid);
    if (/(delete|remove)/i.test(m)) { db.blogs = db.blogs.filter(b => b !== old); save(); return ok(1); }
    const tit = (g('title') || g('subject') || g('tit')).trim(), con = (g('content') || g('body') || g('message') || g('con') || g('description')).trim();
    if (!tit && !con) { console.log('  !! Blog không có nội dung:', m, [...q.keys()].join(',')); return { error_code: 1 }; }
    if (old) { old.tit = tit || old.tit; old.con = con || old.con; save(); return ok(1); }
    const b = addBlog(u, tit, con); save();
    return ok({ ...b, blogId: b.bid });
  }

  // ---- Trạng thái (lưu lại để danh sách chat và hồ sơ hiện bản mới nhất)
  if (/status/i.test(m) && /(update|set|change)/i.test(m)) {
    const text = (g('status') || g('statusMessage') || g('message') || g('content')).trim();
    u.status = text; if (text) post(u, text); save();
    return ok({ status: text || DEFAULT_STATUS, list: views(db.feeds.slice(0, 1), u) });
  }

  // ---- Bạn bè, tìm kiếm
  // lấy uid người kia từ bất kỳ tham số nào (tên tham số mỗi màn hình một khác)
  const targets = [...q].filter(([k]) => !/^(method|viewerId|session_key|sign|page|count|records)$/i.test(k))
    .flatMap(([, v]) => v.split(',')).map(byId).filter(x => x && x !== u);
  const person = x => ({ ...card(x), ifr: isFriend(u, x) ? '1' : '0' });
  if (/do(un)?(vote|like)/i.test(m)) {
    const cid = g('commentId') || g('cid'), key = cid ? 'c' + cid : g('feedId') || g('photoId') || g('objectId') || g('id');
    if (!key) { console.log('  !! Thích mà không rõ đối tượng:', m, [...q.keys()].join(',')); return { error_code: 1 }; }
    const l = (db.votes[key] || []).filter(x => x !== u.uid);
    if (!/doun/i.test(m)) l.push(u.uid);
    db.votes[key] = l; save(); return ok(l.length);
  }
  const everyone = () => db.users.filter(x => x !== u).map(person);
  // màn soạn tin nhắn xin danh sách không có "username": trả mọi người để nhắn được cho bất kỳ ai
  if (m === 'Friend.getList') return list(g('fields') === 'userid,displayname,tinyurl' ? everyone() : friendsOf(byId(g('userId')) || u), q);
  if (/^Friend\.(add|remove)Interest$/i.test(m)) {
    const ids = targets.map(x => x.uid), old = interests(u).filter(id => !ids.includes(id));
    u.interests = /add/i.test(m) ? old.concat(ids) : old; save(); return ok(1);
  }
  if (/^Friend\.removeFriendRequest/i.test(m)) { u.requests = arr(u, 'requests').filter(id => !targets.some(x => x.uid === id)); save(); return ok(1); }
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
    return list(db.users.filter(x => x !== u && (x.name + ' ' + shown(x)).toLowerCase().includes(t)).map(person), q);
  }

  // ---- Bảng tin, cá nhân, bình luận
  if (m === 'User.commentWall') { post(u, g('message'), g('uidTo')); note(g('uidTo'), u.name + ' viết lên tường nhà bạn'); save(); return ok({ list: views(db.feeds.slice(0, 1), u) }); }
  if (m === 'Feed.getDetail') {
    const c = db.comments['f' + g('feedId')] || [];
    const l = db.votes[g('feedId')] || [];
    return ok({ feed: view(db.feeds.find(f => f.fei === g('feedId')), u) || {}, like: { tot: l.length, lid: l.includes(u.uid) ? 1 : 0, list: likers(g('feedId')) }, comm: { tot: c.length, list: c.map(x => cm(x, u)) } });
  }
  if (/^Feed\.(delete|remove)/i.test(m)) { for (const v of q.values()) removePost(u, v); save(); return ok(true); }
  const key = /^(Feed\.Comment|Comment\.getlist)$/.test(m) ? 'f' + g('feedId') : /^PhotoComment/.test(m) ? 'p' + g('photoId')
    : /^AlbumComment/.test(m) ? 'a' + g('albumId') : 'b' + g('blogId');
  if (m === 'Feed.Comment') { const c = addComment(u, key, g('message')); const f = db.feeds.find(x => x.fei === g('feedId')); if (f && f.aid !== u.uid) note(f.aid, u.name + ' đã bình luận bài của bạn'); save(); const d = cm(c, u); return ok({ ...d, list: [d] }); }
  if (/Comment\.add$/.test(m)) { const d = cm(addComment(u, key, g('content') || g('message')), u); save(); return ok({ ...d, list: [d] }); }
  if (/Comment\.get[Ll]ist$/.test(m)) return m === 'Comment.getList' ? ok((db.comments[key] || []).map(x => cm(x, u))) : list((db.comments[key] || []).map(x => cm(x, u)), q);
  if (/comment/i.test(m) && /(delete|remove)/i.test(m)) {
    const ids = [g('commentId'), g('cid'), g('cmid'), g('id')].filter(Boolean);
    for (const k in db.comments) {
      const mine = k[0] === 'f' && db.feeds.some(f => 'f' + f.fei === k && f.aid === u.uid);   // chủ bài được xóa bình luận
      db.comments[k] = db.comments[k].filter(c => !(ids.includes(c.cid) && (c.uid === u.uid || mine)));
    }
    save(); return ok(1);
  }

  // ---- Photo (mỗi người một album)
  const owner = g('userId') || u.uid, photos = db.photos.filter(p => p.owner === owner);
  const album = { id: owner, name: 'Ảnh của ' + name(owner), thumbnail_url: photos[0] ? photos[0].url : '', totalimages: String(photos.length), total_cmt: '0', create_date: String(now()) };
  if (m === 'Album.getList') return list([album], q);
  if (m === 'Album.getDetail') return ok(album);
  if (m === 'Photo.getList' || m === 'Photo.getListByPhoto') return list(photos, q);
  if (m === 'Photo.getDetail') return ok(db.photos.find(p => p.id === g('photoId')) || {});
  const isAvatar = /avatar/i.test(m) || [...q].some(([k, v]) => k !== 'method' && ((/avatar/i.test(k) && v && !/^(0|false)$/i.test(v)) || /^avatar$/i.test(v)));
  if (!file && isAvatar) {                       // chọn ảnh đã tải lên làm avatar
    const p = db.photos.find(x => x.id === g('photoId') && x.owner === u.uid);
    if (p) { u.avt = p.url; save(); return ok(card(u)); }
  }
  if (file || /(upload|addPhoto)/i.test(m)) {
    if (!file) return { error_code: 1 };
    const id = String(nextId()), fn = id + '.' + imageType(file), url = base + '/uploads/' + fn, to = g('uidTo') || u.uid;
    fs.writeFileSync(path.join('uploads', fn), file);
    const p = { id, owner: u.uid, album_id: u.uid, url, thumbnail: url, name: g('description') || 'Ảnh', description: g('description'), total_comment: '0', total_cmt: '0' };
    db.photos.unshift(p); if (isAvatar) u.avt = url;
    const feed = post(u, isAvatar ? 'Đã đổi ảnh đại diện' : ('Đã tải lên một ảnh ' + p.description).trim(), to);
    feed.att = JSON.stringify({ nam: p.name, cap: '', des: p.description, href: url, med: [{ href: url, src: url }] });
    save();
    return ok({ ...p, avt: u.avt || '', avatar: u.avt || '', photoId: id, list: [view(feed, u)] });
  }

  // ---- Blog (mỗi trạng thái dài hơn 100 ký tự cũng là một bài blog)
  const blogs = db.blogs.concat(db.feeds.filter(f => f.msg.length > 100).map(f => ({ bid: f.fei, uid: f.aid, tit: f.msg.slice(0, 40), con: f.msg, time: f.ctd })))
    .filter(b => !b.uid || b.uid === owner).map(b => ({ dpn: name(b.uid) || 'Zing Me', sco: '0', tim: b.time, total_cmt: String((db.comments['b' + b.bid] || []).length), tvb: '0', ...b, dpn: name(b.uid) || 'Zing Me' }));
  if (m === 'Blog.getList') return list(blogs, q);
  if (m === 'Blog.getDetail') { const b = blogs.filter(x => String(x.bid) === g('blogId')); return { error_code: 0, data: { ...(b[0] || {}), list: b }, Data: b }; }

  // ---- Thông báo
  const notes = db.notes.filter(n => n.uid === u.uid);
  if (m === 'Notification.getUnread') return ok(notes.filter(n => n.unread).length);
  if (m === 'Notification.getList') { notes.forEach(n => n.unread = false); save(); return ok(notes.slice(0, 30)); }
  console.log('  !! API chưa hỗ trợ:', m);
  // lệnh lạ nhưng có mã bài đã được thích, hoặc có danh sách mã người dùng: trả về những người đó
  const liked = [...q.values()].find(v => db.votes[v] && db.votes[v].length);
  if (liked) return list(likers(liked), q);
  const asked = [...q].filter(([k]) => /ids|uids/i.test(k)).flatMap(([, v]) => v.split(',')).map(byId).filter(Boolean).map(card);
  if (asked.length) return list(asked, q);
  return { ...ok({ list: [] }), Data: [] };
}

const APPS_PAGE = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<style>body{margin:0;background:#fff;text-align:center;font-family:sans-serif;color:#333}img{width:90%;max-width:420px;margin-top:40px}p{font-size:17px;font-weight:bold;margin:20px 12px 8px}small{font-size:12px;color:#888}</style></head>'
  + '<body><img src="/logo.jpg" alt="Zing Me"><p>Mục ứng dụng hiện chưa được hỗ trợ</p><small>Vui lòng quay lại trang chủ!</small></body></html>';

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

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fails = {};                                 // chống dò mật khẩu: tối đa 10 lần sai / 10 phút
const ACTIONS = { banbe: 'Bạn bè', thongtin: 'Thông tin tài khoản', avatar: 'Thay đổi hình đại diện', gobai: 'Gỡ bài viết', ten: 'Đổi tên tài khoản', matkhau: 'Đổi mật khẩu', xoa: 'Xoá tài khoản' };
const INFO = { hoten: 'Họ tên', ngaysinh: 'Ngày sinh', gioitinh: 'Giới tính', thanhpho: 'Thành phố', email: 'Email', sdt: 'Số điện thoại' };
const myPosts = u => db.feeds.filter(f => f.aid === u.uid || f.uid === u.uid);
const myBlogs = u => db.blogs.filter(b => b.uid === u.uid);
// gỡ một bài viết hoặc blog của chính mình (bài đăng ảnh thì xóa luôn ảnh)
function removePost(u, id) {
  const b = myBlogs(u).find(x => String(x.bid) === id);
  if (b) { db.blogs = db.blogs.filter(x => x !== b); delete db.comments['b' + id]; return true; }
  const f = myPosts(u).find(x => x.fei === id);
  if (!f) return false;
  let href = '';
  if (f.att) try { href = JSON.parse(f.att).href || ''; } catch (e) {}
  const p = href && db.photos.find(x => x.url === href && x.owner === f.aid);
  if (p) {
    db.photos = db.photos.filter(x => x !== p); delete db.comments['p' + p.id];
    const a = byId(p.owner); if (a && a.avt === p.url) a.avt = '';
    try { fs.unlinkSync(path.join('uploads', path.basename(p.url))); } catch (e) { if (e.code !== 'ENOENT') console.log('Không xóa được ảnh:', e.code); }
  }
  const a = byId(f.aid); if (a && a.status === f.msg) a.status = '';
  db.feeds = db.feeds.filter(x => x !== f); delete db.comments['f' + id]; delete db.votes[id];
  return true;
}
function removeAccount(u) {
  const id = u.uid, mine = f => f.aid === id || f.uid === id;
  const gone = db.photos.filter(p => p.owner === id);
  for (const p of gone) try { fs.unlinkSync(path.join('uploads', path.basename(p.url))); } catch (e) { if (e.code !== 'ENOENT') console.log('Không xóa được ảnh:', e.code); }
  const keys = [...db.feeds.filter(mine).map(f => 'f' + f.fei), ...gone.map(p => 'p' + p.id), 'a' + id, ...db.blogs.filter(b => b.uid === id).map(b => 'b' + b.bid)];
  for (const k of keys) delete db.comments[k];
  for (const k in db.comments) db.comments[k] = db.comments[k].filter(c => c.uid !== id);
  for (const k in db.votes) db.votes[k] = db.votes[k].filter(x => x !== id);
  db.feeds = db.feeds.filter(f => !mine(f));
  db.photos = db.photos.filter(p => p.owner !== id);
  db.blogs = db.blogs.filter(b => b.uid !== id);
  db.threads = db.threads.filter(t => t.from !== id && t.to !== id);
  db.chats = db.chats.filter(c => c.fromU !== id && String(c.to) !== id);
  db.notes = db.notes.filter(n => n.uid !== id);
  db.users = db.users.filter(x => x !== u);
  for (const x of db.users) { x.friends = arr(x, 'friends').filter(v => v !== id); x.requests = arr(x, 'requests').filter(v => v !== id); }
}
function account(u, a, q, file, base) {
  const g = k => (q.get(k) || '').trim(), bad = msg => ({ msg }), good = msg => { save(); return { msg, ok: true }; };
  if (a === 'thongtin') {
    const i = {};
    for (const k in INFO) i[k] = g(k).slice(0, 100);
    if (i.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.email)) return bad('Email chưa đúng định dạng.');
    if (i.sdt && !/^\+?[\d .-]{6,20}$/.test(i.sdt)) return bad('Số điện thoại chỉ gồm chữ số.');
    if (i.ngaysinh && !/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(i.ngaysinh)) return bad('Ngày sinh nhập theo dạng ngày/tháng/năm, ví dụ 05/09/2000.');
    if (!['', '1', '2'].includes(i.gioitinh)) i.gioitinh = '';
    u.info = i; u.intro = g('gioithieu').slice(0, 200); return good('Đã lưu thông tin.');
  }
  if (a === 'banbe') {
    if (q.get('find') !== null && !q.get('op')) return { msg: '' };
    const [op, id] = g('op').split(':'), x = byId(id);
    if (!x || x === u) return bad('Không tìm thấy người này.');
    const waiting = arr(u, 'requests').includes(x.uid);
    if (op === 'ok' && waiting) { befriend(u, x); note(x.uid, shown(u) + ' đã đồng ý kết bạn'); return good('Đã là bạn bè.'); }
    if (op === 'no') { u.requests = u.requests.filter(v => v !== id); return good('Đã từ chối lời mời.'); }
    if (op === 'del') { u.friends = arr(u, 'friends').filter(v => v !== id); x.friends = arr(x, 'friends').filter(v => v !== u.uid); return good('Đã huỷ kết bạn.'); }
    if (op === 'add' && !isFriend(u, x)) {
      if (waiting) { befriend(u, x); return good('Đã là bạn bè.'); }
      if (!arr(x, 'requests').includes(u.uid)) { x.requests.push(u.uid); note(x.uid, shown(u) + ' muốn kết bạn với bạn'); }
      return good('Đã gửi lời mời kết bạn.');
    }
    return bad('Không thực hiện được.');
  }
  if (a === 'gobai') {
    let n = 0;
    for (const [k, v] of q) if (/^bai\d+$/.test(k) && removePost(u, v)) n++;
    return n ? good('Đã gỡ ' + n + ' bài viết.') : bad('Bạn chưa chọn bài nào.');
  }
  if (a === 'avatar') {
    if (!file) return bad('Hãy chọn một tệp ảnh JPG, PNG hoặc GIF.');
    const id = String(nextId()), fn = id + '.' + imageType(file), url = base + '/uploads/' + fn;
    fs.writeFileSync(path.join('uploads', fn), file);
    db.photos.unshift({ id, owner: u.uid, album_id: u.uid, url, thumbnail: url, name: 'Ảnh đại diện', description: '', total_comment: '0', total_cmt: '0' });
    u.avt = url; post(u, 'Đã đổi ảnh đại diện');
    return good('Đã thay đổi hình đại diện.');
  }
  if (a === 'ten') {
    const nn = g('newname').toLowerCase();
    if (!nn || nn.length > 50) return bad('Tên mới phải từ 1 đến 50 ký tự.');
    if (nn === u.name.toLowerCase()) return bad('Tên mới trùng tên hiện tại.');
    if (taken(nn, u)) return bad('Tên này đã có người dùng.');
    (u.oldNames = u.oldNames || []).push(u.name); u.name = nn;
    return good('Đã đổi tên thành "' + nn + '". Hãy đăng xuất rồi đăng nhập trong app bằng tên mới.');
  }
  if (a === 'matkhau') {
    const np = q.get('newpass') || '';
    if (np.length < 4 || np !== q.get('newpass2')) return bad('Mật khẩu mới phải từ 4 ký tự và hai ô phải giống nhau.');
    u.web = np; delete u.password; mark(u, 'web'); u.skey = crypto.randomBytes(24).toString('hex');
    return good('Đã đổi mật khẩu. Hãy đăng xuất rồi đăng nhập lại trong app.');
  }
  if (a === 'xoa') {
    if (!g('confirm')) return bad('Bạn cần đánh dấu ô xác nhận để xoá.');
    removeAccount(u);
    return good('Đã xoá tài khoản. Hãy đăng xuất trong app.');
  }
  return bad('Hãy chọn một mục.');
}
// đăng nhập trên trang web
function signIn(q, from) {
  const n = (q.get('user') || '').trim().toLowerCase(), pw = q.get('pass') || '';
  const f = fails[from] && Date.now() - fails[from].t < 6e5 ? fails[from] : (fails[from] = { n: 0, t: Date.now() });
  if (f.n >= 10) return { msg: 'Sai quá nhiều lần, hãy thử lại sau 10 phút.' };
  const u = db.users.find(x => x.name.toLowerCase() === n);
  const good = u && pw && (samePw(u.web, pw) || samePw(u.password, pw));
  // tài khoản cũ chưa có mật khẩu web: đặt theo lần gõ này nếu app vừa đăng nhập từ cùng địa chỉ mạng
  const first = u && !u.web && pw.length >= 4 && recent(u, 'app');
  if (good || first) {
    if (!u.web) { u.web = pw; save(); }
    mark(u, 'web'); return { u };
  }
  f.n++;
  console.log('Trang tài khoản đăng nhập sai:', JSON.stringify(n), u ? '' : '(không có tên này)');
  if (!u) return { msg: 'Không có tài khoản tên này.' };
  return { msg: u.web ? 'Sai mật khẩu.' : 'Tài khoản cũ: hãy đăng nhập trong app trước, rồi trong 10 phút đăng nhập lại ở đây bằng cùng mạng.' };
}
const signups = {};
function register(q, from) {
  const n = (q.get('user') || '').trim().toLowerCase(), pw = q.get('pass') || '';
  const s = signups[from] && Date.now() - signups[from].t < 36e5 ? signups[from] : (signups[from] = { n: 0, t: Date.now() });
  if (s.n >= 5) return { msg: 'Bạn đã tạo quá nhiều tài khoản, hãy thử lại sau.' };
  if (!/^[a-z0-9._@-]{3,50}$/.test(n)) return { msg: 'Tên tài khoản từ 3 ký tự, viết liền không dấu (chữ, số, . _ - @).' };
  if (pw.length < 4 || pw !== q.get('pass2')) return { msg: 'Mật khẩu từ 4 ký tự và hai ô phải giống nhau.' };
  if (taken(n)) return { msg: 'Tên này đã có người dùng.' };
  if (db.users.length >= 500) return { msg: 'Máy chủ đã đủ 500 tài khoản.' };
  const u = { uid: String(++db.maxUid), name: n, web: pw, skey: crypto.randomBytes(24).toString('hex') };
  u.interests = db.users.map(x => x.uid);             // tài khoản mới quan tâm mọi người
  db.users.push(u); post(u, 'Mình vừa tham gia Zing Me!'); save(); s.n++; mark(u, 'web');
  return { u, ok: true, msg: 'Đăng ký thành công! Trong 10 phút, hãy mở app và đăng nhập bằng cùng mạng.' };
}
function accountPage(a, res, u, find) {
  const inp = (label, k, type, val, hint) => '<p>' + label + '<br><input name="' + k + '" type="' + type + '" value="' + esc(val || '') + '"' + (hint ? ' placeholder="' + hint + '"' : '') + '></p>';
  const css = 'body{margin:0;background:#fff;font:15px sans-serif;color:#333;text-align:center}.w{max-width:420px;margin:0 auto;padding:12px}img{width:220px;max-width:70%}'
    + 'h3{color:#1583d6;margin:6px 0 14px}a.b,input[type=submit]{display:block;width:100%;box-sizing:border-box;-webkit-box-sizing:border-box;margin:10px 0;padding:13px;border:0;border-radius:24px;background:#1e9be0;color:#fff;font-size:16px;font-weight:bold;text-decoration:none}'
    + '.c1{background:#5cb531!important}.c2{background:#f58220!important}.c3{background:#e8247a!important}p{text-align:left;margin:10px 0}'
    + 'input[type=text],input[type=password],input[type=file],select{width:100%;box-sizing:border-box;-webkit-box-sizing:border-box;margin-top:4px;padding:10px;font-size:15px;border:1px solid #ccc;border-radius:8px;background:#fff}'
    + 'label.r{display:block;text-align:left;border-bottom:1px solid #eee;padding:10px 0;word-wrap:break-word}small{color:#999}'
    + '.h{text-align:left;font-weight:bold;color:#1583d6;border-bottom:2px solid #1583d6;padding:6px 0;margin:16px 0 8px}.h span{background:#1583d6;color:#fff;border-radius:10px;padding:1px 8px;font-size:12px}.e{color:#999;padding:8px}'
    + 'table.f{width:100%;text-align:left;border:1px solid #e3eaf2;border-radius:12px;margin:8px 0;padding:6px}td.l{width:62px;vertical-align:top}.av{display:block;width:52px;height:52px;border-radius:26px;background:#cfe6fa;color:#1672c4;font-size:24px;font-weight:bold;line-height:52px;text-align:center;object-fit:cover}'
    + 'button.s{border:0;border-radius:16px;padding:7px 14px;margin-top:6px;font-weight:bold;color:#fff}button.g{background:#5cb531}button.n{background:#e9edf2;color:#555}button.b2{background:#1e9be0}'
    + 'summary{display:block;cursor:pointer;margin:8px 0;padding:11px;border-radius:24px;background:#e9f4fd;color:#1583d6;font-weight:bold}details[open] summary{display:none}'
    + 'label.post{display:-webkit-box;display:flex;-webkit-box-align:center;align-items:center;text-align:left;border:1px solid #e3eaf2;border-radius:14px;padding:12px;margin:10px 0;box-shadow:0 2px 6px rgba(0,0,0,.06);word-wrap:break-word}'
    + '.post input{width:20px;height:20px;margin:0 12px 0 0;flex-shrink:0}.info{display:block;-webkit-box-flex:1;flex:1;min-width:0;line-height:1.6}.tag{background:#e9f4fd;color:#1583d6;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:bold}img.thumb{width:56px;height:56px;object-fit:cover;border-radius:10px;margin-left:10px}'
    + '.m{background:#fdecec;color:#b02020;padding:10px;border-radius:8px}.ok{background:#e9f7e2;color:#2d6d12}.back{display:inline-block;margin-top:8px;color:#888}';
  const link = k => '/taikhoan?k=' + u.skey + (k ? '&amp;a=' + k : '');
  const form = action => '<form method="post" action="' + action + '" enctype="multipart/form-data">';
  const send = (label, cls) => '<input type="submit"' + (cls ? ' class="' + cls + '"' : '') + ' value="' + label + '"></form>';
  let body = res && res.msg ? '<p class="m' + (res.ok ? ' ok' : '') + '">' + esc(res.msg) + '</p>' : '';
  if (a === 'register') {
    body += res && res.ok ? '<a class="b" href="/taikhoan">Vào trang tài khoản</a>'
      : '<h3>Đăng ký tài khoản mới</h3>' + form('/register') + inp('Tên tài khoản', 'user', 'text') + inp('Mật khẩu', 'pass', 'password') + inp('Nhập lại mật khẩu', 'pass2', 'password') + send('Đăng ký', 'c1') + '<a class="back" href="/taikhoan">Đã có tài khoản? Đăng nhập</a>';
  } else if (!u) {
    body += '<h3>Đăng nhập</h3>' + form('/taikhoan' + (ACTIONS[a] ? '?a=' + a : '')) + inp('Tên tài khoản', 'user', 'text') + inp('Mật khẩu', 'pass', 'password') + send('Đăng nhập') + '<a class="back" href="/register">Chưa có tài khoản? Đăng ký</a>';
  } else if (!ACTIONS[a]) {
    body += '<h3>Xin chào, ' + esc(shown(u)) + '</h3>' + Object.keys(ACTIONS).map((k, i) => '<a class="b' + (k === 'xoa' ? ' c3' : ['', ' c1', ' c2'][i % 3]) + '" href="' + link(k) + '">' + ACTIONS[k] + '</a>').join('');
  } else {
    body += '<h3>' + ACTIONS[a] + '</h3>' + form(link(a));
    const i = u.info || {};
    if (a === 'banbe') {
      const face = x => x.avt ? '<img class="av" src="' + esc(x.avt) + '" alt="">' : '<span class="av">' + esc(Array.from(shown(x))[0].toUpperCase()) + '</span>';
      const card1 = (x, inner) => '<table class="f"><tr><td class="l">' + face(x) + '</td><td><b>' + esc(shown(x)) + '</b><br><small>' + esc(x.name) + '</small><br>' + inner + '</td></tr></table>';
      const btns = (x, list) => list.map(([op, t, cls]) => '<button class="s ' + cls + '" name="op" value="' + op + ':' + x.uid + '">' + t + '</button>').join(' ');
      const part = (title, items, empty) => '<div class="h">' + title + ' <span>' + items.length + '</span></div>' + (items.slice(0, 3).join('') || '<div class="e">' + empty + '</div>')
        + (items.length >= 4 ? '<details><summary>Xem thêm (' + (items.length - 3) + ')</summary>' + items.slice(3).join('') + '</details>' : '');
      const req = arr(u, 'requests').map(byId).filter(Boolean), fr = arr(u, 'friends').map(byId).filter(Boolean), t = (find || '').trim().toLowerCase();
      const others = db.users.filter(x => x !== u && !isFriend(u, x) && !req.includes(x) && (x.name + ' ' + shown(x)).toLowerCase().includes(t)).slice(0, 50);
      body += part('Lời mời kết bạn', req.map(x => card1(x, btns(x, [['ok', 'Đồng ý', 'g'], ['no', 'Từ chối', 'n']]))), 'Chưa có lời mời nào.')
        + part('Bạn bè', fr.map(x => card1(x, btns(x, [['del', 'Huỷ kết bạn', 'n']]))), 'Bạn chưa có bạn bè.')
        + '</form>' + form(link(a)) + inp('', 'find', 'text', find, 'Nhập tên cần tìm') + send('Tìm bạn') + form(link(a))
        + part('Gợi ý kết bạn', others.map(x => card1(x, arr(x, 'requests').includes(u.uid) ? '<small>Đã gửi lời mời</small>' : btns(x, [['add', '+ Kết bạn', 'b2']]))), 'Không tìm thấy ai.') + '</form>';
    } else if (a === 'thongtin') body += '<p>Lời giới thiệu<br><input name="gioithieu" type="text" maxlength="200" value="' + esc(u.intro || '') + '" placeholder="' + esc(DEFAULT_STATUS) + '"></p>' + inp(INFO.hoten, 'hoten', 'text', i.hoten) + inp(INFO.ngaysinh, 'ngaysinh', 'text', i.ngaysinh, 'ngày/tháng/năm')
      + '<p>Giới tính<br><select name="gioitinh">' + [['', 'Không công khai'], ['1', 'Nam'], ['2', 'Nữ']].map(([v, t]) => '<option value="' + v + '"' + ((i.gioitinh || '') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></p>'
      + inp(INFO.thanhpho, 'thanhpho', 'text', i.thanhpho) + inp(INFO.email, 'email', 'text', i.email) + inp(INFO.sdt, 'sdt', 'text', i.sdt) + send('Lưu thay đổi');
    else if (a === 'gobai') {
      const photo = f => { try { return JSON.parse(f.att).href || ''; } catch (e) { return ''; } };
      const items = myPosts(u).map(f => ({ id: f.fei, text: f.msg, t: f.ctd, img: photo(f), kind: photo(f) ? 'Ảnh' : 'Trạng thái' }))
        .concat(myBlogs(u).map(b => ({ id: b.bid, text: b.tit, t: b.time, img: '', kind: 'Blog' }))).sort((x, y) => y.t - x.t).slice(0, 100);
      const date = t => new Date((Number(t) + 7 * 3600) * 1000).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+:\d+).*/, '$3/$2/$1 $4');
      const rows = items.map((x, n) => '<label class="post"><input type="checkbox" name="bai' + n + '" value="' + esc(x.id) + '">'
        + '<span class="info"><span class="tag">' + x.kind + '</span> <small>' + date(x.t) + '</small><br>' + esc(x.text.slice(0, 120) || '(không có chữ)') + '</span>'
        + (x.img ? '<img class="thumb" src="' + esc(x.img) + '" alt="">' : '') + '</label>');
      body += items.length ? '<p class="e">Bạn có ' + items.length + ' bài viết. Chọn bài muốn gỡ.</p>' + rows.slice(0, 4).join('')
        + (rows.length > 4 ? '<details><summary>Xem thêm (' + (rows.length - 4) + ')</summary>' + rows.slice(4).join('') + '</details>' : '')
        + send('Gỡ bài đã chọn', 'c3') : '<p>Bạn chưa có bài viết nào.</p></form>';
    } else if (a === 'avatar') body += '<p>Ảnh mới<br><input type="file" name="photo" accept="image/*"></p>' + send('Lưu thay đổi');
    else if (a === 'ten') body += inp('Tên tài khoản mới', 'newname', 'text') + send('Lưu thay đổi');
    else if (a === 'matkhau') body += inp('Mật khẩu mới', 'newpass', 'password') + inp('Nhập lại mật khẩu mới', 'newpass2', 'password') + send('Lưu thay đổi');
    else body += '<p class="m">Ảnh, bài viết, tin nhắn và bạn bè của bạn sẽ mất vĩnh viễn.</p><p><label><input type="checkbox" name="confirm" value="1"> Tôi chắc chắn muốn xoá</label></p>' + send('Xoá tài khoản', 'c3');
    body += '<a class="back" href="' + link('') + '">&laquo; Quay lại</a>';
  }
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tài khoản Zing Me</title><style>' + css + '</style></head><body><div class="w"><img src="/logo.jpg" alt="Zing Me">' + body + '</div></body></html>';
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
      const from = String(req.socket.remoteAddress).replace('::ffff:', '');
      // trang kiểm tra: mở http://<địa chỉ server>/ping bằng trình duyệt điện thoại
      if (/^\/+ping$/.test(p)) { console.log('PING từ', from); res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('OK - server Zing Me v17'); }
      // chỉ nhận đường dẫn app dùng; bỏ qua (không in, không ghi log) các máy quét trên mạng
      if (!/^\/+(api(\/[a-z]+)?|notify|uploads\/\d+\.(jpg|png|gif)|frs\/mapi2\/[a-z]+(\/[a-z]+)?|tuvi|logo\.jpg|icons\/[a-z]+\.png|apps|taikhoan|register)\/*$/i.test(p)) { res.writeHead(404); return res.end(); }
      if (!/notify/.test(p)) console.log(new Date().toLocaleTimeString(), from, req.method, p, q.get('method') || '');
      const img = p.match(/\/uploads\/(\d+\.(jpg|png|gif))$/);
      if (img) {
        const f = path.join('uploads', img[1]);
        if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/' + (img[2] === 'jpg' ? 'jpeg' : img[2]) }); return res.end(fs.readFileSync(f));
      }
      const icon = p.match(/\/icons\/([a-z]+\.png)$/i);
      if (icon) {
        const f = path.join('icons', icon[1]);
        if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(fs.readFileSync(f));
      }
      if (/\/logo\.jpg$/.test(p)) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(fs.readFileSync('logo.jpg')); }
      if (/\/apps$/.test(p)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(APPS_PAGE); }
      if (/tuvi/.test(req.url)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(tuvi(q.get('t'))); }
      const raw = Buffer.concat(chunks), type = req.headers['content-type'] || '';
      let file = null;
      if (/multipart/.test(type)) file = multipart(raw, type, q);
      else if (imageType(raw)) file = raw;            // app gửi thẳng dữ liệu ảnh
      else for (const [k, v] of new URLSearchParams(raw.toString())) q.set(k, v);
      if (/\/register\/*$/i.test(p)) {
        const r = req.method === 'POST' ? register(q, from) : null;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(accountPage('register', r, null));
      }
      if (/\/taikhoan\/*$/i.test(p)) {
        clientIp = from;
        const a = q.get('a') || '';
        let u = db.users.find(x => x.skey === q.get('k')), r = null;
        if (req.method === 'POST') {
          if (u) r = account(u, a, q, file, req.headers.host ? 'http://' + req.headers.host : BASE);
          else { r = signIn(q, from); u = r.u; }
          if (u && !db.users.some(x => x === u && (x.skey === q.get('k') || r.u))) u = null;   // vừa xóa hoặc đổi mật khẩu
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(accountPage(a, r, u, q.get('find') || ''));
      }
      if (/\/notify/.test(p)) return setTimeout(() => reply(req, res, { error_code: 0, data: [] }), 25000);
      clientIp = from;
      const host = req.headers.host ? 'http://' + req.headers.host : BASE;
      out = /\/frs\/mapi2\//i.test(p) ? handle254(q, p, host) : handle(q, file, host);
      const hide = t => t.replace(/[0-9a-f]{48}/g, '<skey>');
      const params = [...q].map(([k, v]) => k + '=' + (/pass|pw/i.test(k) ? '***' : v.slice(0, 80))).join('&');
      try {
        if (fs.existsSync('app.log') && fs.statSync('app.log').size > 5e6) fs.renameSync('app.log', 'app.old.log');
        fs.appendFileSync('app.log', hide(req.method + ' ' + p + ' ? ' + params + '\n  => ' + hide(JSON.stringify(out)).slice(0, 3000)) + '\n');
      } catch (e) { console.log('Không ghi được app.log:', e.code); }
    } catch (e) { console.error(e); out = { error_code: 1 }; }
    reply(req, res, out);
  });
}).on('error', e => { console.error('Không mở được cổng', PORT, e.code); process.exit(1); })
  .listen(PORT, () => console.log('Zing Me v17 - API đang chạy ở cổng ' + PORT + ' - số tài khoản: ' + db.users.length));

// Lỗi trong app khi đăng ảnh: nó đọc đúng Content-Length byte TỪ DỮ LIỆU ĐÃ GIẢI NÉN.
// Nên ở đây làm cho cỡ nén bằng đúng cỡ giải nén (đệm khoảng trắng vào JSON và chú thích vào đầu gzip).
function uploadGzip(json) {
  const text = Buffer.concat([json, Buffer.alloc(256, ' ')]);
  const gz = zlib.gzipSync(text), head = Buffer.from(gz.slice(0, 10));
  head[3] |= 0x10;                                  // cờ FCOMMENT
  const pad = Buffer.alloc(text.length - gz.length, 'x'); pad[pad.length - 1] = 0;
  return Buffer.concat([head, pad, gz.slice(10)]);
}

// Chỉ nén gzip khi phía app yêu cầu
function reply(req, res, out) {
  let body = Buffer.from(JSON.stringify(out));
  const head = { 'Content-Type': 'application/json; charset=utf-8' };
  if (/ZiNgMeMoBiLe/.test(req.headers['content-type'] || '')) { body = uploadGzip(body); head['Content-Encoding'] = 'gzip'; }
  else if (/gzip/.test(req.headers['accept-encoding'] || '')) { body = zlib.gzipSync(body); head['Content-Encoding'] = 'gzip'; }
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
