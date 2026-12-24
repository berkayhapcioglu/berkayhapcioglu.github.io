/*
 * King Legends paneli: Hile Kalkanı yardımcıları (Docs/anti-cheat.md). Düz script, modül değil: window.KLHile.
 * Çizim panelde (index.html); hesap burada. Testi: node Tools/tests/panel_hile_test.mjs (Node 20+).
 *
 *  - parseMarks / strength: oyuncu kartındaki "cheat" (kayıtla gelen defter) ve "cheatDev" (bu cihazın defteri).
 *    Yalnız şu işaretler sayılır: s (kayıt oyun dışında değişti), j (sunucu saati görülünce oyunun saati 2 saatten
 *    fazla ilerideydi). b (saat geri alındı) ve f (eski sürüm yazdı) yalnız bilgi: tek başına hiç listelenmez.
 *    Oyun süresi, oto av saatleri, çoklu hesap, çok altın HİÇBİR ZAMAN işaret değildir.
 *  - verifyAppleJws: StoreKit 2 işlem imzası (x5c zinciri Apple Root CA - G3'e kadar, ES256).
 *  - verifyPlay: Google Play satın alma imzası (SHA1withRSA, Play Console'daki lisans anahtarı).
 * Hiçbiri kendiliğinden bir şey yapmaz: panel gösterir, karar yöneticinin.
 */
(function (root) {
  'use strict';

  var APP_ID = 'com.berkayhapcioglu.kinglegends';

  // Apple Root CA - G3 (DER, base64). SHA-256: 63343ABF B89A6A03 EBB57E9B 3F5FA7BE 7C4F5C75 6F3017B3 A8C488C3 653E9179
  var APPLE_ROOT_G3 =
    'MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBD' +
    'ZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgx' +
    'OTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQK' +
    'DApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtf' +
    'TjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4ia' +
    'pIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZL' +
    'uN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==';

  // Apple'ın zincirdeki işaret uzantıları: ara sertifika (WWDR) ve imzalayan (App Store işlem imzası)
  var OID_APPLE_INTERMEDIATE = '1.2.840.113635.100.6.2.1';
  var OID_APPLE_LEAF = '1.2.840.113635.100.6.11.1';
  var OID_BASIC_CONSTRAINTS = '2.5.29.19';
  var SIG_ALGS = {
    '1.2.840.10045.4.3.2': 'SHA-256',
    '1.2.840.10045.4.3.3': 'SHA-384'
  };
  var CURVES = {
    '1.2.840.10045.3.1.7': { name: 'P-256', size: 32 },
    '1.3.132.0.34': { name: 'P-384', size: 48 }
  };

  // ------------------------------------------------------------------ İşaret defteri

  var ORDER = 'xsjbf';
  var NAMES = {
    x: 'imkânsız sayı (oyunun verebileceğinden fazla Kor / Mitik / güç)',
    s: 'kayıt oyun dışında değişti',
    j: 'saat ileri alınmıştı (sunucu gördü)',
    b: 'saat geri alındı (bilgi)',
    f: 'eski sürüm yazdı (bilgi)'
  };

  /**
   * "s2,j1@1763300000" → { s: 2, j: 1, at: 1763300000000 } (at milisaniye: son işaretin anı). Bozuk parçalar atlanır,
   * aynı harf iki kez yazılmışsa toplanır.
   */
  function parseMarks(text) {
    var out = { at: 0 };
    if (!text || typeof text !== 'string') return out;
    var body = text;
    var a = text.indexOf('@');
    if (a >= 0) {
      var at = parseInt(text.substring(a + 1), 10);
      if (isFinite(at) && at > 0) out.at = at * 1000;
      body = text.substring(0, a);
    }
    body.split(',').forEach(function (part) {
      part = part.trim();
      if (!/^[a-z][0-9]+$/.test(part)) return;
      var k = part.charAt(0);
      var v = parseInt(part.substring(1), 10);
      if (v > 0) out[k] = (out[k] || 0) + v;
    });
    return out;
  }

  function asMarks(x) { return typeof x === 'string' || x == null ? parseMarks(x || '') : x; }

  /** İki defter (kart: cheat ve cheatDev), harf başına büyük olan: aynı olay iki defterde iki kez sayılmaz. */
  function mergeMarks(a, b) {
    a = asMarks(a); b = asMarks(b);
    var out = { at: Math.max(a.at || 0, b.at || 0) };
    [a, b].forEach(function (m) {
      Object.keys(m).forEach(function (k) { if (k !== 'at' && m[k] > 0) out[k] = Math.max(out[k] || 0, m[k]); });
    });
    return out;
  }

  /** "kayıt oyun dışında değişti ×2 · saat ileri alınmıştı (sunucu gördü) ×1" */
  function describe(a, b) {
    var m = mergeMarks(a, b);
    var parts = [];
    ORDER.split('').forEach(function (k) { if (m[k] > 0) parts.push(NAMES[k] + ' ×' + m[k]); });
    return parts.join(' · ');
  }

  /**
   * Kartın gücü: 'strong' (birden çok kanıt; işaretlemeyi düşünmeye değer), 'watch' (tek kanıt; yalnız izle), ''
   * (listelenmez). strong: x ≥ 1, s ≥ 2, ya da s ≥ 1 ve j ≥ 1, ya da j ≥ 3. watch: s = 1 ya da j 1-2. b ve f hiç sayılmaz.
   * a, b: parseMarks sonucu ya da ham metin (kart: cheat, cheatDev).
   */
  function strength(a, b) {
    var m = mergeMarks(a, b);
    var s = m.s || 0, j = m.j || 0, x = m.x || 0;
    if (x >= 1 || s >= 2 || (s >= 1 && j >= 1) || j >= 3) return 'strong';
    if (s === 1 || j >= 1) return 'watch';
    return '';
  }

  // ------------------------------------------------------------------ Bayt yardımcıları

  function b64ToBytes(s) {
    s = String(s).replace(/[\s]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function utf8(s) { return new TextEncoder().encode(s); }

  function utf8Decode(bytes) { return new TextDecoder('utf-8', { fatal: false }).decode(bytes); }

  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function subtle() {
    var c = root.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!c || !c.subtle) throw new Error('Bu tarayıcıda imza denetimi yok (WebCrypto).');
    return c.subtle;
  }

  // ------------------------------------------------------------------ DER (yalnız gereken kadar)

  function node(bytes, pos) {
    if (pos + 2 > bytes.length) throw new Error('DER: kısa');
    var tag = bytes[pos];
    var len = bytes[pos + 1];
    var p = pos + 2;
    if (len & 0x80) {
      var n = len & 0x7f;
      if (n < 1 || n > 4) throw new Error('DER: uzunluk');
      len = 0;
      for (var i = 0; i < n; i++) len = len * 256 + bytes[p++];
    }
    if (p + len > bytes.length) throw new Error('DER: taşma');
    return { tag: tag, start: pos, body: p, end: p + len };
  }

  function kids(bytes, n) {
    var out = [];
    var p = n.body;
    while (p < n.end) {
      var c = node(bytes, p);
      out.push(c);
      p = c.end;
    }
    return out;
  }

  function oid(bytes, n) {
    var parts = [];
    var v = 0;
    for (var p = n.body; p < n.end; p++) {
      v = v * 128 + (bytes[p] & 0x7f);
      if (!(bytes[p] & 0x80)) {
        if (parts.length === 0) {
          var first = v < 80 ? Math.floor(v / 40) : 2;
          parts.push(first, v - first * 40);
        } else parts.push(v);
        v = 0;
      }
    }
    return parts.join('.');
  }

  function time(bytes, n) {
    var s = String.fromCharCode.apply(null, bytes.subarray(n.body, n.end));
    var y, rest;
    if (n.tag === 0x17) { y = parseInt(s.substring(0, 2), 10); y += y < 50 ? 2000 : 1900; rest = s.substring(2); }
    else if (n.tag === 0x18) { y = parseInt(s.substring(0, 4), 10); rest = s.substring(4); }
    else throw new Error('DER: zaman');
    return Date.UTC(y, parseInt(rest.substring(0, 2), 10) - 1, parseInt(rest.substring(2, 4), 10),
      parseInt(rest.substring(4, 6), 10), parseInt(rest.substring(6, 8), 10), parseInt(rest.substring(8, 10), 10) || 0);
  }

  /** X.509 sertifikasından denetim için gerekenler. */
  function parseCert(bytes) {
    var cert = node(bytes, 0);
    var top = kids(bytes, cert);
    if (top.length < 3) throw new Error('sertifika: yapı');
    var tbs = top[0];
    var f = kids(bytes, tbs);
    var i = 0;
    if (f[i].tag === 0xa0) i++;            // [0] sürüm
    i++;                                    // seri no
    i++;                                    // imza algoritması (dıştaki ile aynı)
    var issuer = f[i++];
    var validity = kids(bytes, f[i++]);
    var subject = f[i++];
    var spki = f[i++];
    var exts = {};
    var isCA = false;
    for (; i < f.length; i++) {
      if (f[i].tag !== 0xa3) continue;      // [3] uzantılar
      var list = kids(bytes, kids(bytes, f[i])[0]);
      list.forEach(function (e) {
        var ek = kids(bytes, e);
        var id = oid(bytes, ek[0]);
        var val = ek[ek.length - 1];
        exts[id] = bytes.subarray(val.body, val.end);
        if (id === OID_BASIC_CONSTRAINTS) {
          var bc = kids(bytes, node(bytes, val.body));   // SEQUENCE { cA BOOLEAN, pathLen }
          bc.forEach(function (x) { if (x.tag === 0x01 && bytes[x.body] !== 0) isCA = true; });
        }
      });
    }
    var spkiKids = kids(bytes, spki);
    var alg = kids(bytes, spkiKids[0]);
    var curve = alg.length > 1 && alg[1].tag === 0x06 ? oid(bytes, alg[1]) : '';
    var sigAlg = oid(bytes, kids(bytes, top[1])[0]);
    var sigBits = top[2];
    if (sigBits.tag !== 0x03) throw new Error('sertifika: imza');
    return {
      tbs: bytes.subarray(tbs.start, tbs.end),
      issuer: bytes.subarray(issuer.start, issuer.end),
      subject: bytes.subarray(subject.start, subject.end),
      spki: bytes.subarray(spki.start, spki.end),
      curve: curve,
      sigAlg: sigAlg,
      sig: bytes.subarray(sigBits.body + 1, sigBits.end),
      notBefore: time(bytes, validity[0]),
      notAfter: time(bytes, validity[1]),
      exts: exts,
      isCA: isCA
    };
  }

  /** ECDSA DER imzası (SEQUENCE{r,s}) → WebCrypto'nun beklediği r||s. */
  function ecdsaRaw(der, size) {
    var seq = node(der, 0);
    var rs = kids(der, seq);
    var out = new Uint8Array(size * 2);
    [0, 1].forEach(function (k) {
      var v = der.subarray(rs[k].body, rs[k].end);
      while (v.length > size && v[0] === 0) v = v.subarray(1);
      if (v.length > size) throw new Error('imza: boy');
      out.set(v, k * size + (size - v.length));
    });
    return out;
  }

  function importEc(cert) {
    var c = CURVES[cert.curve];
    if (!c) return Promise.reject(new Error('anahtar: eğri'));
    return subtle().importKey('spki', cert.spki, { name: 'ECDSA', namedCurve: c.name }, false, ['verify']);
  }

  /** child'ın imzası parent'ın anahtarıyla doğru mu. */
  function signedBy(child, parent) {
    var hash = SIG_ALGS[child.sigAlg];
    var c = CURVES[parent.curve];
    if (!hash || !c) return Promise.resolve(false);
    if (!sameBytes(child.issuer, parent.subject)) return Promise.resolve(false);
    var raw;
    try { raw = ecdsaRaw(child.sig, c.size); } catch (e) { return Promise.resolve(false); }
    return importEc(parent).then(function (key) {
      return subtle().verify({ name: 'ECDSA', hash: hash }, key, raw, child.tbs);
    });
  }

  // ------------------------------------------------------------------ Apple (StoreKit 2)

  function fail(why, extra) {
    var r = { ok: false, why: why };
    if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
    return r;
  }

  /**
   * StoreKit 2 işlem imzası (receipts kaydındaki "jws"). want: { tx, product } (verilirse içerikle karşılaştırılır),
   * rootB64 yalnız testte. Sonuç: { ok, why, env ('Production' | 'Sandbox' = TestFlight), revoked (iade), payload }.
   * Zincir: x5c[0] imzalayan ← x5c[1] Apple WWDR ara sertifikası ← panelin içindeki Apple Root CA - G3 (x5c[2] kullanılmaz).
   * Geçerlilik tarihi işlemin imzalandığı ana (signedDate) göre denetlenir: eski satın almalar da doğrulanabilsin.
   */
  function verifyAppleJws(jws, want, rootB64) {
    want = want || {};
    return Promise.resolve().then(function () {
      if (!jws || typeof jws !== 'string') return fail('imza yok');
      var parts = jws.split('.');
      if (parts.length !== 3) return fail('imza bozuk');
      var header, payload;
      try {
        header = JSON.parse(utf8Decode(b64ToBytes(parts[0])));
        payload = JSON.parse(utf8Decode(b64ToBytes(parts[1])));
      } catch (e) { return fail('imza okunamadı'); }
      if (header.alg !== 'ES256') return fail('beklenmeyen algoritma');
      if (!header.x5c || header.x5c.length !== 3) return fail('sertifika zinciri eksik');
      var leaf, mid, top;
      try {
        leaf = parseCert(b64ToBytes(header.x5c[0]));
        mid = parseCert(b64ToBytes(header.x5c[1]));
        top = parseCert(b64ToBytes(rootB64 || APPLE_ROOT_G3));
      } catch (e) { return fail('sertifika okunamadı'); }
      if (!mid.exts[OID_APPLE_INTERMEDIATE] || !mid.isCA) return fail('ara sertifika Apple değil');
      if (!leaf.exts[OID_APPLE_LEAF]) return fail('imzalayan Apple değil');
      var when = typeof payload.signedDate === 'number' ? payload.signedDate : Date.now();
      var dated = [leaf, mid, top].every(function (c) { return when >= c.notBefore && when <= c.notAfter; });
      if (!dated) return fail('sertifika o tarihte geçerli değil');
      if (CURVES[leaf.curve] === undefined || CURVES[leaf.curve].name !== 'P-256') return fail('imzalayan anahtar türü');
      var extra = { env: payload.environment || '', payload: payload };
      return signedBy(mid, top).then(function (okMid) {
        if (!okMid) return fail('zincir Apple köküne bağlanmıyor', extra);
        return signedBy(leaf, mid).then(function (okLeaf) {
          if (!okLeaf) return fail('imzalayan sertifika zincire bağlanmıyor', extra);
          var sig = b64ToBytes(parts[2]);
          if (sig.length !== 64) return fail('imza boyu', extra);
          return importEc(leaf).then(function (key) {
            return subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, utf8(parts[0] + '.' + parts[1]));
          }).then(function (good) {
            if (!good) return fail('imza tutmuyor', extra);
            if (payload.bundleId !== APP_ID) return fail('başka uygulamanın imzası', extra);
            if (want.tx && String(payload.transactionId) !== String(want.tx)) return fail('işlem numarası tutmuyor', extra);
            if (want.product && payload.productId !== want.product) return fail('ürün tutmuyor', extra);
            return { ok: true, why: '', env: extra.env, revoked: !!payload.revocationDate, payload: payload };
          });
        });
      });
    }).catch(function (e) { return fail('denetlenemedi: ' + (e && e.message ? e.message : e)); });
  }

  // ------------------------------------------------------------------ Google Play

  /**
   * Play Console > uygulama > Para kazanma kurulumu > Lisanslama'daki base64 anahtar (herkese açık anahtar, gizli değil).
   * Boşsa Android satın almaları "denetlenemedi" görünür. PlayBilling.cs'teki PlayStoreKeys.LicenseKey ile aynı olmalı.
   */
  /**
   * Play'de başka kimlikle açılan ürünler (Play kimliği → oyunun kimliği). Abonelik kimliği Play'de en fazla 40 harf:
   * vip.monthly Play'de "vip" (taban plan "monthly"). Oyun makbuza kendi kimliğini yazar, imzalı metinde Play'inki durur.
   * IapCore.cs'teki PlayIds ile aynı tablo.
   */
  var PLAY_IDS = { 'com.berkayhapcioglu.kinglegends.vip': 'com.berkayhapcioglu.kinglegends.vip.monthly' };

  var api = {
    playKey: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApvlvwjHXCrOzUA4locShJ7IkuWvG7V3A5pXhro6O9f6r3pmaDBeuqcaD+7D2IIjMaVJopkQ/zpZMBqAWSLVJRkdJ5DEzgRutYrh/5RiT+Vwy5Iys2um1d7Uk/1bYBp5Q8PyK//0mMuLlj86uVufGWAcRyBRhmXfjbQTvldi5ukkfeuk4IRPEpk9WEopGMvfkAmgAU6sp/NLMWfJkxVSpPLLkUtHOzlGujzSz6QtsgSceMdvcwmkLzJ6eVeFEhMGtVgoYBNpz0Ye1TNWxu5PpQoG18Wht7QZfKM4UvOUQdHpqG2WC0CSPKOUR7tJnioXarhgJegiZEVf7hT0+sgJXFwIDAQAB'
  };

  /**
   * Google Play satın alma imzası (receipts kaydındaki "json" ve "sig"). want: { tx, product }.
   * Sonuç: { ok, why, payload }. tx Play'de orderId (yoksa purchaseToken'ın başı) olabilir; ikisine de bakılır.
   */
  function verifyPlay(json, sig, want, key) {
    want = want || {};
    key = key || api.playKey;
    return Promise.resolve().then(function () {
      if (!key) return fail('lisans anahtarı panelde yok');
      if (!json || !sig) return fail('imza yok');
      var payload = null;
      try { payload = JSON.parse(json); } catch (e) { return fail('satın alma okunamadı'); }
      return subtle().importKey('spki', b64ToBytes(key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-1' }, false, ['verify'])
        .then(function (k) {
          return subtle().verify({ name: 'RSASSA-PKCS1-v1_5' }, k, b64ToBytes(sig), utf8(json));
        })
        .then(function (good) {
          var extra = { payload: payload };
          if (!good) return fail('imza tutmuyor', extra);
          if (payload.packageName && payload.packageName !== APP_ID) return fail('başka uygulamanın imzası', extra);
          var product = PLAY_IDS[payload.productId] || payload.productId;
          if (want.product && product !== want.product) return fail('ürün tutmuyor', extra);
          if (want.tx) {
            var t = String(want.tx);
            var token = String(payload.purchaseToken || '');
            if (t !== String(payload.orderId || '') && t !== token && token.indexOf(t) !== 0) return fail('işlem numarası tutmuyor', extra);
          }
          return { ok: true, why: payload.purchaseState === 0 || payload.purchaseState === undefined ? '' : 'ödeme bekliyor', payload: payload };
        });
    }).catch(function (e) { return fail('denetlenemedi: ' + (e && e.message ? e.message : e)); });
  }

  /**
   * receipts/{tx} kaydı (oyunun yazdığı: p, tx, plat, jws | json + sig) → { ok, why, env, payload }.
   * ok false ise sebep "why"da; panel bunu "imzasız satın alma" diye gösterir (yalnız bilgi, kendiliğinden işaret değil).
   */
  function verifyReceipt(r) {
    if (!r) return Promise.resolve(fail('kayıt yok'));
    var want = { tx: r.tx, product: r.p };
    if (r.plat === 'ios') return verifyAppleJws(r.jws, want);
    if (r.plat === 'android') return verifyPlay(r.json, r.sig, want);
    return Promise.resolve(fail('bilinmeyen platform'));
  }

  api.parseMarks = parseMarks;
  api.mergeMarks = mergeMarks;
  api.strength = strength;
  api.describe = describe;
  api.NAMES = NAMES;
  api.verifyAppleJws = verifyAppleJws;
  api.verifyPlay = verifyPlay;
  api.verifyReceipt = verifyReceipt;
  api._parseCert = parseCert;
  api._appleRoot = APPLE_ROOT_G3;
  api._signedBy = signedBy;
  root.KLHile = api;
})(typeof window !== 'undefined' ? window : globalThis);
