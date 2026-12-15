import 'dart:async';
import 'derive.dart';
import 'dart:convert';
import 'dart:isolate';
import 'dart:math';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import 'package:pointycastle/export.dart'
    show PBKDF2KeyDerivator, HMac, SHA256Digest, Pbkdf2Parameters;
import 'package:unorm_dart/unorm_dart.dart' as norm;
import 'package:web3dart/web3dart.dart';
import 'package:wallet/wallet.dart' show EthereumAddress;

typedef Data = Map<String, dynamic>;
const origin = 'https://chainvote-campus-2026.pages.dev';
String hx(List<int> bytes) => bytesToHex(bytes, include0x: true);
String randomHex(int n) {
  final random = Random.secure();
  return bytesToHex(List.generate(n, (_) => random.nextInt(256)));
}

Never fail(String message) => throw Notice(message);

class Notice implements Exception {
  final String message;
  Notice(this.message);
  @override
  String toString() => message;
}

String human(Object e) => e is Notice
    ? e.message
    : e is TimeoutException
    ? '网络响应超时，请刷新核对结果后再试'
    : '操作未完成，请检查网络或输入内容后重试';
String short(String a) =>
    a.length > 18 ? '${a.substring(0, 8)}…${a.substring(a.length - 5)}' : a;

Future<Data> api(
  String path, {
  String? token,
  Data? body,
  String? method,
}) async {
  final request = http.Request(
    method ?? (body == null ? 'GET' : 'POST'),
    Uri.parse('$origin/api/$path'),
  )..followRedirects = false;
  request.headers.addAll({
    'Origin': origin,
    'Content-Type': 'application/json',
    if (token != null) 'Authorization': 'Bearer $token',
  });
  if (body != null) request.bodyBytes = utf8.encode(jsonEncode(body));
  final res = await http.Response.fromStream(
    await request.send().timeout(const Duration(seconds: 23)),
  ).timeout(const Duration(seconds: 20));
  if (res.statusCode >= 500) fail('云端暂时不可用，请刷新确认最新状态');
  final result = jsonDecode(utf8.decode(res.bodyBytes)) as Data;
  if (res.statusCode == 401) fail('登录已过期，请重新登录');
  if (res.statusCode >= 300) fail(result['error'] ?? '请求失败');
  return result;
}

String proofOf(String username, String password, String salt) {
  if (!RegExp(r'^[\da-f]{48}$').hasMatch(salt)) fail('登录参数无效');
  String derive(String input, Uint8List s) {
    final k = PBKDF2KeyDerivator(HMac(SHA256Digest(), 64))
      ..init(Pbkdf2Parameters(s, 600000, 32));
    return hx(k.process(utf8.encode(input)));
  }

  return derive(
    derive(password, utf8.encode('ChainVote account login v1\x00$username')),
    hexToBytes(salt),
  );
}

Data checkedStore(Data input) {
  final k = input['keystore'] ?? input;
  final c = k['crypto'] ?? k['Crypto'];
  final d = c['kdfparams'];
  final int n = d['n'], r = d['r'], p = d['p'];
  bool valid(dynamic s, int size) =>
      s is String &&
      s.length == size &&
      RegExp(r'^[a-f0-9]+$', caseSensitive: false).hasMatch(s);
  if (k['version'] != 3 ||
      c['cipher'] != 'aes-128-ctr' ||
      c['kdf'] != 'scrypt' ||
      n < 16384 ||
      n > 262144 ||
      (n & (n - 1)) != 0 ||
      r < 1 ||
      r > 8 ||
      p < 1 ||
      p > 4 ||
      r * p * n > 2097152 ||
      d['dklen'] != 32 ||
      !valid(k['address'], 40) ||
      !valid(c['mac'], 64) ||
      !valid(c['ciphertext'], 64) ||
      !valid(c['cipherparams']['iv'], 32) ||
      !RegExp(r'^[a-fA-F0-9]{32,128}$').hasMatch(d['salt']))
    fail('备份文件不符合 ChainVote V3 加密钱包格式');
  if (input['keystore'] != null &&
      input['address'] != null &&
      input['address'].toString().toLowerCase() !=
          '0x${k['address'].toString().toLowerCase()}')
    fail('备份地址不匹配');
  return {
    'version': 3,
    'address': k['address'],
    'crypto': {
      'kdf': 'scrypt',
      'cipher': 'aes-128-ctr',
      'ciphertext': c['ciphertext'],
      'mac': c['mac'],
      'cipherparams': {'iv': c['cipherparams']['iv']},
      'kdfparams': {
        for (final f in ['n', 'r', 'p', 'dklen', 'salt']) f: d[f],
      },
    },
  };
}

typedef KeyPair = ({EthPrivateKey key, Data store});
KeyPair generate(String password) {
  final rng = Random.secure();
  final key = EthPrivateKey.fromHex(randomHex(32));
  final data =
      jsonDecode(
            Wallet.createNew(
              key,
              norm.nfkc(password),
              rng,
              scryptN: 131072,
            ).toJson(),
          )
          as Data;
  data['address'] = key.address.without0x;
  return (key: key, store: checkedStore(data));
}

KeyPair decrypt(Data input, String password) {
  try {
    final store = checkedStore(input);
    // D1 deliberately strips UUIDs; this field is not used for decryption.
    final key = Wallet.fromJson(
      jsonEncode({...store, 'id': '00000000-0000-4000-8000-000000000000'}),
      norm.nfkc(password),
    ).privateKey;
    if (key.address.without0x != store['address'].toString().toLowerCase())
      fail('备份地址校验失败');
    return (key: key, store: store);
  } on Notice {
    rethrow;
  } catch (_) {
    fail('密码不正确或加密钱包已损坏');
  }
}

String validateAddress(String input) {
  try {
    final a = EthereumAddress.fromHex(input.trim(), enforceEip55: true).with0x;
    if (BigInt.parse(a) != BigInt.zero) return a;
  } catch (_) {}
  fail('请输入有效的非零钱包地址');
}

class Account {
  final KeyPair keys;
  final String name;
  String? token;
  Account(this.keys, this.name);
  String get address => keys.key.address.with0x;
  Data get backup => {
    'format': 'chainvote-keystore-v1',
    'address': address,
    'label': name,
    'keystore': keys.store,
  };
  Future<void> authorize() async {
    final c = await api('auth/challenge', body: {'address': address});
    final nonce = c['nonce'], msg = c['message'] as String;
    final expiry =
        msg.split('\n').elementAtOrNull(4)?.replaceFirst('Expires: ', '') ?? '';
    final time = DateTime.tryParse(expiry);
    final expected =
        'ChainVote wallet profile sign-in\nOrigin: $origin\nAddress: $address\nNonce: $nonce\nExpires: $expiry\nThis signature does not cast a vote or grant election eligibility.';
    if (time == null ||
        time.difference(DateTime.now()).inMinutes.abs() > 10 ||
        !RegExp(r'^[a-f0-9]{48}$').hasMatch(nonce) ||
        expected != msg)
      fail('登录签名校验失败，请检查系统时间');
    final signature = hx(
      keys.key.signPersonalMessageToUint8List(utf8.encode(expected)),
    );
    final result = await api(
      'auth/verify',
      body: {'nonce': nonce, 'signature': signature},
    );
    if (result['address'] != address) fail('签名地址不一致');
    token = result['token'];
  }

  Future<void> logout() async {
    final t = token;
    token = null;
    if (t != null) {
      try {
        await api('session', method: 'DELETE', token: t);
      } catch (_) {}
    }
  }

  Future<Data> request(String path, {Data? body, String? method}) async {
    if (token == null) fail('请先验证账号');
    return api(path, token: token, body: body, method: method);
  }
}

Future<Account> access(
  String mode,
  String input,
  String password, {
  Data? backup,
}) async {
  final user = norm.nfkc(input).trim().toLowerCase();
  final cloud = ['登录', '注册', '绑定'].contains(mode);
  if (cloud &&
      !RegExp(
        r'^[a-z0-9\p{Script=Han}_-]{2,24}$',
        unicode: true,
      ).hasMatch(user))
    fail('用户名需为 2–24 个汉字、字母、数字、下划线或短横线');
  if (password.isEmpty ||
      password.length > 256 ||
      ((cloud || mode == '创建') && password.length < 12))
    fail('密码需为 12–256 个字符');
  final Data credentials = {};
  if (cloud) {
    final String salt = mode == '登录'
        ? (await api(
            'auth/challenge',
            body: {'action': 'account-salt', 'username': user},
          ))['salt']
        : randomHex(24);
    final proof = await deviceProof(user, password, salt);
    credentials.addAll({'username': user, 'salt': salt, 'proof': proof});
  }
  if (mode == '登录') {
    backup = await api(
      'auth/challenge',
      body: {'action': 'unlock-account', ...credentials},
    );
    if (backup['username'] != user) fail('用户名不匹配');
  }
  final data = backup;
  final pair = await Isolate.run(
    () => data != null ? decrypt(data, password) : generate(password),
  );
  final a = Account(
    pair,
    cloud
        ? user
        : input.isEmpty
        ? '本机账户'
        : input,
  );
  if (!cloud) return a;
  try {
    await a.authorize();
    if (mode != '登录') {
      final r = await a.request(
        'profile',
        method: 'PUT',
        body: {
          'action': 'register-account',
          ...credentials,
          'keystore': pair.store,
        },
      );
      if (r['address'] != a.address || r['username'] != user) fail('注册信息不一致');
    }
    return a;
  } catch (_) {
    await a.logout();
    rethrow;
  }
}
