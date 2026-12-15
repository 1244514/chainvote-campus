import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/services.dart' show rootBundle;
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web3dart/web3dart.dart';
import 'package:wallet/wallet.dart' show EthereumAddress, EtherAmount;
import 'identity.dart';

const phases = ['草稿', '待开始', '进行中', '已结束'];
const explorer = 'https://evmtestnet.confluxscan.org';
int now() => DateTime.now().millisecondsSinceEpoch ~/ 1000;
String date(int t) => DateTime.fromMillisecondsSinceEpoch(
  t * 1000,
).toLocal().toString().substring(0, 16);
String wei(BigInt b) {
  final s = b.toString().padLeft(19, '0');
  return '${s.substring(0, s.length - 18)}.${s.substring(s.length - 18)}'
      .replaceFirst(RegExp(r'0+$'), '')
      .replaceFirst(RegExp(r'\.$'), '');
}

String tag(int b) => '0x${b.toRadixString(16)}';
String topicId(int b) => '0x${b.toRadixString(16).padLeft(64, '0')}';
int number(dynamic n) => n is BigInt ? n.toInt() : int.parse(n.toString());
EthereumAddress addr(String s) => EthereumAddress.fromHex(validateAddress(s));
String toAddr(dynamic x) => (x as EthereumAddress).with0x;

class Poll {
  final Data json;
  Poll(this.json);
  int get id => json['id'];
  int get start => json['start'];
  int get end => json['end'];
  int get total => json['total'];
  int get count => json['count'];
  String get title => json['title'];
  String get text => json['text'];
  String get owner => json['owner'];
  int get phase => json['phase'];
  bool get open => phase == 0 && start > now();
  List get options => json['options'] ?? [];
  List get counts => json['counts'] ?? [];
}

class Chain {
  final http.Client client = http.Client();
  final String? testNode;
  Chain({this.testNode});
  late Data artifact, config;
  late DeployedContract contract;
  late List<String> endpoints;
  String get address => contract.address.with0x;
  int get first => config['deploymentBlock'];
  final Set<String> trusted = {};
  int rpcId = 0;
  Future<void> init({Data? artifactData, Data? deployment}) async {
    artifact =
        artifactData ??
        jsonDecode(await rootBundle.loadString('assets/contract.json'));
    config =
        deployment ??
        jsonDecode(
          await rootBundle.loadString('assets/deployment.conflux.json'),
        );
    if (config['chainId'] != 71) fail('网络配置错误');
    endpoints = testNode == null
        ? [config['rpc'], 'https://evmtestnet.confluxrpc.org']
        : [testNode!];
    contract = DeployedContract(
      ContractAbi.fromJson(jsonEncode(artifact['abi']), 'CampusVoting'),
      addr(config['address']),
    );
  }

  String normalize(String code) {
    var x = code.toLowerCase().replaceFirst('0x', '');
    for (final slots in (artifact['immutableReferences'] as Map).values) {
      for (final slot in slots) {
        final pos = slot['start'] * 2 as int, len = slot['length'] * 2 as int;
        x = x.replaceRange(pos, pos + len, '0' * len);
      }
    }
    return x;
  }

  Future<dynamic> raw(String url, String method, List params) async {
    final id = ++rpcId;
    final r = await client
        .post(
          Uri.parse(url),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'id': id,
            'jsonrpc': '2.0',
            'method': method,
            'params': params,
          }),
        )
        .timeout(const Duration(seconds: 14));
    if (r.statusCode != 200) throw Exception('RPC unavailable');
    final resp = jsonDecode(r.body);
    if (resp['id'] != id) throw Exception('RPC mismatch');
    if (resp['error'] != null) {
      final msg = resp['error']['message'].toString();
      if (RegExp(
        'rate limit|too many requests',
        caseSensitive: false,
      ).hasMatch(msg))
        throw Exception('throttle');
      if (RegExp(
        'block range|range too|too many logs|more than|limited to',
        caseSensitive: false,
      ).hasMatch(msg))
        fail('区块范围过大');
      if (method == 'eth_estimateGas' || method == 'eth_sendRawTransaction')
        fail('交易未能确认，请核对资格、时间、余额及交易记录。');
      throw Exception('RPC refused');
    }
    return resp['result'];
  }

  Future<void> verify(String url) async {
    if (number(await raw(url, 'eth_chainId', [])) != 71)
      throw Exception('network');
    if (!trusted.contains(url)) {
      final code = await raw(url, 'eth_getCode', [address, 'latest']);
      if (normalize(code) != normalize(artifact['deployedBytecode']))
        throw Exception('contract');
      trusted.add(url);
    }
  }

  Future<dynamic> rpc(String method, List params) async {
    for (int i = 0; i < 3; i++) {
      final url = endpoints[i % endpoints.length];
      try {
        if (!trusted.contains(url)) await verify(url);
        return await raw(url, method, params);
      } on Notice {
        rethrow;
      } catch (_) {
        await Future.delayed(Duration(milliseconds: 400 * (i + 1)));
      }
    }
    fail('测试网节点暂时不可用，请检查网络并刷新');
  }

  Future<int> height() async => number(await rpc('eth_blockNumber', []));
  Future<Data> block(int b) async =>
      await rpc('eth_getBlockByNumber', [tag(b), false]);
  Future<List> call(String name, List args, [int? b]) async {
    final f = contract.function(name);
    final raw = await rpc('eth_call', [
      {'to': address, 'data': hx(f.encodeCall(args))},
      b == null ? 'latest' : tag(b),
    ]);
    return f.decodeReturnValues(raw);
  }

  Future<dynamic> one(String name, List args, [int? b]) async =>
      (await call(name, args, b)).first;
  Future<Poll> poll(int id, int b, {int? timestamp}) async {
    final args = [BigInt.from(id)];
    final List e = await one('getElection', args, b);
    final start = number(e[4]), end = number(e[5]);
    final int phase = timestamp != null
        ? (!e[6]
              ? 0
              : timestamp < start
              ? 1
              : timestamp < end
              ? 2
              : 3)
        : number(await one('getPhase', args, b));
    final r = timestamp == null ? await call('getResults', args, b) : null;
    return Poll({
      'id': id,
      'owner': toAddr(e[0]),
      'title': e[1],
      'text': e[2],
      'hash': hx(e[3]),
      'start': start,
      'end': end,
      'phase': phase,
      'count': number(e[7]),
      'total': number(e[8]),
      'block': b,
      if (r != null) 'options': r[0],
      if (r != null) 'counts': (r[1] as List).map(number).toList(),
    });
  }

  Future<Data> rights(int id, String account, [int? b]) async {
    final args = [BigInt.from(id), addr(account)];
    final allowed = await one('eligible', args, b);
    final voted = await call('getVote', args, b);
    return {
      'allowed': allowed,
      'voted': voted.first,
      'choice': number(voted.last),
    };
  }

  Future<BigInt> balance(String account) async =>
      BigInt.parse(await rpc('eth_getBalance', [account, 'latest']));
  final _cache = <String, ({int end, String hash, List<Data> rows})>{};
  Future<List<Data>> events(
    String name,
    int b, {
    int? id,
    String? voter,
    void Function(double)? progress,
  }) async {
    final event = contract.event(name);
    final topics = [
      hx(event.signature),
      if (id != null) topicId(id) else if (voter != null) null,
      if (voter != null) topicIdAddress(voter),
    ];
    final cacheKey = jsonEncode(topics);
    final snapshot = (await block(b))['hash'];
    final last = _cache[cacheKey];
    final rows = <Data>[];
    int start = first, step = 64000;
    if (last != null &&
        last.end <= b &&
        (await block(last.end))['hash'] == last.hash) {
      rows.addAll(last.rows);
      start = last.end + 1;
    }
    while (start <= b) {
      final end = min(b, start + step - 1);
      List logs;
      try {
        logs = await rpc('eth_getLogs', [
          {
            'address': address,
            'topics': topics,
            'fromBlock': tag(start),
            'toBlock': tag(end),
          },
        ]);
      } on Notice catch (e) {
        if (e.message != '区块范围过大' || step <= 1) rethrow;
        step = step ~/ 2;
        continue;
      }
      for (final l in logs) {
        final block = number(l['blockNumber']);
        if (l['removed'] == true ||
            l['address'].toString().toLowerCase() != address ||
            block < start ||
            block > end)
          fail('节点返回了无效事件');
        final decoded = event.decodeResults(
          List<String>.from(l['topics']),
          l['data'],
        );
        final a = decoded
            .map(
              (x) => x is EthereumAddress
                  ? x.with0x
                  : x is BigInt
                  ? x.toInt()
                  : x,
            )
            .toList();
        rows.add({
          'args': a,
          'blockNumber': block,
          'transactionHash': l['transactionHash'],
          'logIndex': number(l['logIndex']),
        });
      }
      progress?.call((end - first + 1) / (b - first + 1));
      start = end + 1;
      if (start <= b) await Future.delayed(const Duration(milliseconds: 130));
    }
    if (snapshot != (await block(b))['hash']) fail('快照发生变化，请重试');
    rows.sort(
      (x, y) => x['blockNumber'] == y['blockNumber']
          ? (x['logIndex'] as int).compareTo(y['logIndex'])
          : x['blockNumber'].compareTo(y['blockNumber']),
    );
    _cache[cacheKey] = (end: b, hash: snapshot as String, rows: List.of(rows));
    return rows;
  }

  String topicIdAddress(String a) => '0x${addr(a).without0x.padLeft(64, '0')}';
  Future<List<String>> members(
    int id, {
    void Function(double)? progress,
  }) async {
    final b = await height(), allowed = <String>{};
    for (final row in await events(
      'EligibilityChanged',
      b,
      id: id,
      progress: progress,
    )) {
      final a = row['args'];
      if (a[2]) {
        allowed.add(a[1]);
      } else {
        allowed.remove(a[1]);
      }
    }
    if ((await poll(id, b)).count != allowed.length) {
      _cache.clear();
      fail('资格事件与名单人数不一致');
    }
    return allowed.toList()..sort();
  }

  Future<Data> audit(int id, void Function(double) progress) async {
    final b = await height(), snap = await block(b);
    final p = await poll(id, b);
    final rows = await events('VoteCast', b, id: id, progress: progress);
    final counts = List.filled(p.options.length, 0),
        seen = <String>{},
        errors = <String>[];
    for (final row in rows) {
      final a = row['args'];
      if (!seen.add(a[1])) errors.add('重复地址');
      if (a[0] != id || a[2] >= counts.length) {
        errors.add('无效选票');
      } else {
        counts[a[2]]++;
      }
      if (a[3] < p.start || a[3] >= p.end) errors.add('时间越界');
    }
    if (counts.join(',') != p.counts.join(',') ||
        p.total != rows.length ||
        p.total > p.count)
      errors.add('票数不符');
    if (hx(keccakUtf8(p.text)) != p.json['hash']) errors.add('说明哈希不符');
    if ((await block(b))['hash'] != snap['hash']) fail('区块发生变化，请重试');
    if (errors.isNotEmpty) _cache.clear();
    return {
      'electionId': id,
      'title': p.title,
      'ok': errors.isEmpty,
      'errors': errors,
      'counts': counts,
      'options': p.options,
      'chainTotal': p.total,
      'eventTotal': rows.length,
      'uniqueVoters': seen.length,
      'snapshotBlock': b,
      'snapshotHash': snap['hash'],
      'chainId': 71,
      'contract': address,
      'logs': rows
          .map(
            (row) => {
              'electionId': id,
              'voter': row['args'][1],
              'optionId': row['args'][2],
              'timestamp': row['args'][3],
              'transactionHash': row['transactionHash'],
              'blockNumber': row['blockNumber'],
              'logIndex': row['logIndex'],
            },
          )
          .toList(),
    };
  }

  Future<Data?> receipt(String hash, String owner, String expected) async {
    if (!RegExp(r'^0x[a-fA-F0-9]{64}$').hasMatch(hash)) fail('无效交易哈希');
    final r = await rpc('eth_getTransactionReceipt', [hash]);
    if (r == null) return null;
    if (r['transactionHash'] != hash ||
        r['from'].toString().toLowerCase() != owner ||
        (expected == 'deploy'
            ? r['to'] != null
            : r['to'].toString().toLowerCase() != address) ||
        (await block(number(r['blockNumber'])))['hash'] != r['blockHash'])
      fail('回执区块或签名地址不一致');
    if (number(r['status']) == 1) {
      if (expected == 'deploy') {
        if (normalize(
              await rpc('eth_getCode', [r['contractAddress'], 'latest']),
            ) !=
            normalize(artifact['deployedBytecode']))
          fail('部署字节码不匹配');
      } else if (expected.isNotEmpty) {
        final sig = hx(contract.event(expected).signature);
        if (!(r['logs'] as List).any(
          (l) =>
              l['address'].toString().toLowerCase() == address &&
              l['topics'].first == sig,
        ))
          fail('未找到预期事件，请核对回执');
      }
    }
    return r;
  }

  Future<Data> send(
    Account user,
    String fn,
    List args,
    String expected,
    Future<bool> Function(String) confirm,
    bool Function() current,
    SharedPreferences prefs, {
    Future<void> Function()? validate,
  }) async {
    final owner = user.address;
    final journal = 'pending-$address-$owner';
    if (prefs.containsKey(journal)) fail('有待确认交易，请在我的账户查询回执');
    final deploy = fn == 'deploy';
    final data = deploy
        ? hexToBytes(artifact['bytecode'])
        : contract.function(fn).encodeCall(args);
    final fields = {
      'from': owner,
      if (!deploy) 'to': address,
      'data': hx(data),
    };
    final estimate = number(await rpc('eth_estimateGas', [fields]));
    final gas = max((estimate * 120 + 99) ~/ 100, data.length * 100);
    final price = BigInt.parse(await rpc('eth_gasPrice', []));
    final cap = price * BigInt.from(gas);
    if (price <= BigInt.zero || await balance(owner) < cap)
      fail('测试 CFX 余额不足，请在我的账户领币');
    if (!current() || !await confirm(wei(cap))) fail('已取消，未发送');
    final nonce = number(
      await rpc('eth_getTransactionCount', [owner, 'pending']),
    );
    final url = endpoints.firstWhere(trusted.contains);
    await verify(url);
    if (validate != null) await validate();
    if (!current() || prefs.containsKey(journal)) fail('账号或交易状态已变化');
    final tx = Transaction(
      to: deploy ? null : contract.address,
      nonce: nonce,
      data: data,
      value: EtherAmount.zero(),
      maxGas: gas,
      gasPrice: EtherAmount.inWei(price),
    );
    final signed = signTransactionRaw(tx, user.keys.key, chainId: 71);
    final hash = hx(keccak256(signed));
    if (!await prefs.setString(
      journal,
      jsonEncode({'hash': hash, 'expected': expected, 'fn': fn}),
    ))
      fail('无法记录交易，请检查存储空间');
    if (!current()) {
      await prefs.remove(journal);
      fail('会话已过期');
    }
    try {
      if (await raw(url, 'eth_sendRawTransaction', [hx(signed)]) != hash)
        fail('节点未正确返回交易哈希');
    } catch (_) {
      fail('发送结果未知，请到我的账户查询，切勿重复提交。\n$hash');
    }
    for (int i = 0; i < 50; i++) {
      final r = await receipt(hash, owner, expected);
      if (r != null) {
        await prefs.remove(journal);
        await prefs.setString('last-$address-$owner', hash);
        if (number(r['status']) != 1) fail('链上执行失败：$hash');
        return r;
      }
      await Future.delayed(const Duration(seconds: 2));
    }
    fail('区块确认超时，请在我的账户查询回执。\n$hash');
  }
}
