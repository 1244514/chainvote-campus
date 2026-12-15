import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:file_picker/file_picker.dart';
import 'package:local_auth/local_auth.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:qr_flutter/qr_flutter.dart';

import 'identity.dart';
import 'chain.dart';

const pine = Color(0xff184e42),
    ink = Color(0xff183931),
    sage = Color(0xffe4f1e8),
    lime = Color(0xffdbef9a),
    grey = Color(0xff536c64),
    paper = Color(0xfff4f7f5);
const jsonPretty = JsonEncoder.withIndent('  ');
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const Campus());
}

class Campus extends StatelessWidget {
  const Campus({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'ChainVote',
    debugShowCheckedModeBanner: false,
    locale: const Locale('zh', 'CN'),
    supportedLocales: const [Locale('zh', 'CN')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: ThemeData(
      useMaterial3: true,
      scaffoldBackgroundColor: paper,
      fontFamily: Platform.isWindows ? 'Microsoft YaHei UI' : null,
      colorScheme: ColorScheme.fromSeed(
        seedColor: pine,
        primary: pine,
        surface: Colors.white,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xfff9fbfa),
        enabledBorder: OutlineInputBorder(
          borderSide: const BorderSide(color: Color(0xffd8e4db)),
          borderRadius: BorderRadius.circular(12),
        ),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(80, 46),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
    ),
    home: const Hub(),
  );
}

Text txt(
  String s, {
  double size = 14,
  Color color = ink,
  FontWeight weight = FontWeight.normal,
}) => Text(
  s,
  style: TextStyle(
    color: color,
    fontSize: size,
    fontWeight: weight,
    height: 1.5,
  ),
);
Widget title(String s, {double size = 19, Color color = ink}) =>
    txt(s, size: size, color: color, weight: FontWeight.w700);
Widget stack(List<Widget> widgets, {double gap = 14}) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  mainAxisSize: MainAxisSize.min,
  spacing: gap,
  children: widgets,
);
Widget actions(List<Widget> widgets) => Wrap(
  spacing: 9,
  runSpacing: 9,
  crossAxisAlignment: WrapCrossAlignment.center,
  children: widgets,
);
Widget panel(
  List<Widget> widgets, {
  Color color = Colors.white,
  double pad = 20,
}) => Container(
  padding: EdgeInsets.all(pad),
  decoration: BoxDecoration(
    color: color,
    borderRadius: BorderRadius.circular(18),
    border: Border.all(
      color: color == Colors.white ? const Color(0xffe0e9e3) : color,
    ),
  ),
  child: stack(widgets),
);
Widget chip(String s, {Color bg = sage, Color fg = pine}) => Container(
  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
  decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
  child: txt(s, color: fg, size: 12, weight: FontWeight.w600),
);
Widget ghost(String s, VoidCallback? cb) =>
    OutlinedButton(onPressed: cb, child: Text(s));
Widget primary(String s, VoidCallback? cb, [IconData? icon]) => icon == null
    ? FilledButton(onPressed: cb, child: Text(s))
    : FilledButton.icon(
        onPressed: cb,
        icon: Icon(icon, size: 19),
        label: Text(s),
      );
const menus = <String, IconData>{
  '投票广场': Icons.grid_view_rounded,
  '自助报名': Icons.how_to_reg_outlined,
  '我的参与': Icons.ballot_outlined,
  '我的选票': Icons.receipt_long_outlined,
  '组织方工作台': Icons.edit_calendar_outlined,
  '人员名册': Icons.groups_outlined,
  '管理员中心': Icons.admin_panel_settings_outlined,
  '公开核验': Icons.verified_outlined,
  '我的账户': Icons.person_outline,
  '系统信息': Icons.settings_outlined,
  '使用指南': Icons.help_outline,
};

class Hub extends StatefulWidget {
  const Hub({super.key});
  @override
  State<Hub> createState() => HubState();
}

class HubState extends State<Hub> with WidgetsBindingObserver {
  final chain = Chain(), scroll = ScrollController();
  final inputs = <String, TextEditingController>{};
  final scaffold = GlobalKey<ScaffoldState>();
  SharedPreferences? storage;
  Account? account;
  String get me => account?.address ?? '';
  bool get online => account?.token != null;
  bool admin = false,
      org = false,
      loading = true,
      connected = false,
      consent = false,
      voteOk = false,
      signing = false,
      deviceLock = false,
      locked = false,
      authenticating = false;
  String page = '投票广场',
      backPage = '投票广场',
      mode = '登录',
      error = '',
      busy = '',
      status = '',
      balance = '—',
      profile = '',
      filter = '全部';
  int snapshot = 0, total = 0, limit = 24, epoch = 0, view = 0;
  double? progress;
  List<Poll> polls = [];
  Poll? selected;
  int? choice, returnId;
  String? returnPage;
  Data? rights, report, applications;
  List<Data> roster = [], receipts = [], roleEvents = [];
  List<String>? members;
  Set<String> checked = {};
  Map<int, Data> participation = {};
  String? editing;
  Data? imported;
  DateTime start = DateTime.now().add(const Duration(minutes: 30)),
      end = DateTime.now().add(const Duration(days: 1)),
      touch = DateTime.now();
  final reminded = <String>{};
  late Timer idle, tick;
  bool get desktop => MediaQuery.sizeOf(context).width >= 900;
  bool get manage => admin || org || polls.any((p) => p.owner == me);
  bool get creator => selected != null && selected!.owner == me;
  bool get review => page == '自助报名' ? admin : creator;
  int get eid => page == '投票详情' ? selected!.id : 0;
  String get journal => 'pending-${chain.address}-$me';
  TextEditingController field(String k, [String initial = '']) =>
      inputs.putIfAbsent(k, () => TextEditingController(text: initial));
  String val(String k) => field(k).text.trim();
  void change([VoidCallback? f]) {
    if (mounted) setState(f ?? () {});
  }

  void notify(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(msg), showCloseIcon: true));
  }

  void copy(String s) {
    Clipboard.setData(ClipboardData(text: s));
    notify('已复制');
  }

  void showError(Object e) {
    if (e is Notice && e.message.contains('登录已过期')) {
      account?.token = null;
      applications = null;
      roster = [];
    }
    change(() => error = human(e));
  }

  Future<void> perform(String label, Future<void> Function() fn) async {
    if (busy.isNotEmpty || locked) return;
    final owner = epoch;
    change(() {
      busy = label;
      error = '';
      progress = null;
    });
    try {
      await fn();
    } catch (e) {
      if (owner == epoch) showError(e);
    } finally {
      change(() {
        busy = '';
        progress = null;
      });
    }
  }

  void meter(double n) => change(() => progress = n);
  Future<bool> agree(
    String heading,
    String message, [
    String button = '确认',
  ]) async {
    final active = epoch;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(heading),
        content: SingleChildScrollView(child: SelectableText(message)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('取消'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(button),
          ),
        ],
      ),
    );
    return ok == true && active == epoch && !locked;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    boot();
    idle = Timer.periodic(const Duration(seconds: 10), (_) {
      if (account != null &&
          DateTime.now().difference(touch).inMinutes >= 10 &&
          !signing) {
        logout();
        notify('闲置 10 分钟，已锁定');
      }
      if (!locked && busy.isEmpty && account != null)
        for (final p in polls) {
          if (storage?.getBool('remind-$me-${p.id}') == true)
            for (final t in [p.start, p.end - 600]) {
              if (now() >= t && now() < t + 60 && reminded.add('${p.id}-$t')) {
                notify('${p.title} · ${t == p.start ? '投票已开始' : '距截止约 10 分钟'}');
                SystemSound.play(SystemSoundType.alert);
              }
            }
        }
    });
    tick = Timer.periodic(const Duration(seconds: 45), (_) {
      if (!locked && !loading && busy.isEmpty && page == '投票广场')
        unawaited(refresh());
    });
  }

  @override
  void dispose() {
    tick.cancel();
    idle.cancel();
    WidgetsBinding.instance.removeObserver(this);
    for (final c in inputs.values) {
      c.dispose();
    }
    scroll.dispose();
    chain.client.close();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (account == null || authenticating) return;
    if (state == AppLifecycleState.resumed &&
        DateTime.now().difference(touch).inMinutes >= 10 &&
        !signing) {
      logout();
      return;
    }
    if ((state == AppLifecycleState.hidden ||
            state == AppLifecycleState.paused) &&
        deviceLock &&
        !signing &&
        busy.isEmpty) {
      Navigator.of(context).popUntil((r) => r.isFirst);
      change(() => locked = true);
    }
  }

  Future<void> unlockDevice() async {
    if (authenticating) return;
    authenticating = true;
    try {
      if (await LocalAuthentication().authenticate(
        localizedReason: '确认本人使用当前已登录的 ChainVote 账户',
        persistAcrossBackgrounding: true,
      )) {
        touch = DateTime.now();
        change(() => locked = false);
      }
    } catch (_) {
      notify('设备验证不可用，请退出并使用密码登录');
    } finally {
      authenticating = false;
    }
  }

  Future<void> boot() async {
    await chain.init();
    storage = await SharedPreferences.getInstance();
    try {
      final cache = jsonDecode(
        storage!.getString('public-v2-${chain.address}') ?? '{}',
      );
      if (cache['polls'] != null) {
        polls = [for (final p in cache['polls']) Poll(p)];
        snapshot = cache['block'];
        total = cache['total'];
      }
    } catch (_) {}
    change();
    await refresh();
  }

  Future<void> refresh() async {
    final version = ++view, who = me;
    change(() {
      loading = true;
      error = '';
    });
    try {
      final b = await chain.height(), block = await chain.block(b);
      final count = number(await chain.one('electionCount', [], b));
      final result = <Poll>[];
      for (int i = count; i > max(0, count - limit); i--) {
        if (version != view) return;
        result.add(
          await chain.poll(i, b, timestamp: number(block['timestamp'])),
        );
        if (i % 3 == 0) await Future.delayed(const Duration(milliseconds: 220));
      }
      if (version != view) return;
      total = count;
      polls = result;
      snapshot = b;
      connected = true;
      await storage?.setString(
        'public-v2-${chain.address}',
        jsonEncode({
          'block': b,
          'total': count,
          'polls': polls.map((p) => p.json).toList(),
        }),
      );
      if (who != '' && who == me) await roles();
    } catch (e) {
      if (version == view) {
        connected = false;
        showError(e);
      }
    } finally {
      if (version == view) change(() => loading = false);
    }
  }

  Future<void> roles() async {
    final a = me;
    if (a.isEmpty) return;
    final r = toAddr(await chain.one('admin', [])) == a;
    final o = await chain.one('organizers', [addr(a)]);
    final funds = await chain.balance(a);
    if (a == me)
      change(() {
        admin = r;
        org = o;
        balance = wei(funds);
        connected = true;
      });
  }

  void resetFields() {
    for (final c in inputs.values) {
      c.clear();
    }
    editing = null;
    checked.clear();
    voteOk = false;
    choice = null;
    consent = false;
  }

  void logout() {
    epoch++;
    final old = account;
    if (old != null) unawaited(old.logout());
    if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
    change(() {
      account = null;
      admin = false;
      org = false;
      locked = false;
      deviceLock = false;
      mode = '登录';
      error = '';
      status = '';
      balance = '—';
      profile = '';
      returnPage = null;
      returnId = null;
      rights = null;
      roster = [];
      members = null;
      applications = null;
      receipts = [];
      roleEvents = [];
      participation = {};
      selected = null;
      imported = null;
      page = '我的账户';
      resetFields();
    });
  }

  Future<void> save(String filename, Uint8List bytes) async {
    final target = await FilePicker.platform.saveFile(
      dialogTitle: '保存文件',
      fileName: filename,
      bytes: bytes,
    );
    if (target != null) {
      if (Platform.isWindows)
        await File(target).writeAsBytes(bytes, flush: true);
      notify('文件已保存');
    }
  }

  Future<void> saveJson(String name, Object data) =>
      save('$name.json', utf8.encode(jsonPretty.convert(data)));
  void link(String url) => perform('正在打开', () async {
    if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication))
      fail('无法打开链接');
  });
  void top() {
    if (scroll.hasClients) scroll.jumpTo(0);
  }

  void go(String next) {
    if (busy.isNotEmpty || locked) return;
    if (next == '我的账户' && me.isEmpty) {
      returnPage = page == '自助报名' || page == '投票详情' ? page : null;
      returnId = page == '投票详情' ? selected?.id : null;
    }
    if (next != '我的账户') {
      returnPage = null;
      returnId = null;
    }
    change(() {
      page = next;
      error = '';
      status = '';
      applications = null;
      consent = false;
      editing = null;
      checked = {};
      field('applicant').clear();
      field('class').clear();
    });
    top();
    if (next == '自助报名' && online) perform('查询报名状态', loadApps);
    if (next == '我的参与') perform('核对投票资格', loadRights);
    if (next == '我的选票') perform('读取链上选票', loadReceipts);
    if (next == '人员名册' && online) perform('读取名册', loadRoster);
  }

  Future<void> details(int id) async {
    if (page != '投票详情') backPage = page;
    final b = await chain.height();
    final p = await chain.poll(id, b);
    final r = me.isEmpty ? null : await chain.rights(id, me, b);
    change(() {
      selected = p;
      page = '投票详情';
      connected = true;
      rights = r;
      choice = null;
      voteOk = false;
      consent = false;
      members = null;
      applications = null;
      checked.clear();
      roster = [];
      editing = null;
      for (final k in ['applicant', 'class', 'voters', 'note']) {
        field(k).clear();
      }
    });
    top();
    if (p.open && online) await loadApps();
  }

  void open(int id) => perform('打开链上活动', () => details(id));
  void reload() {
    if (page == '投票详情') {
      open(eid);
      return;
    }
    if (page == '投票广场') {
      perform('刷新区块快照', refresh);
      return;
    }
    if (page == '我的账户' && me.isNotEmpty) {
      perform('刷新身份', roles);
      return;
    }
    go(page);
  }

  Widget input(
    String key,
    String label, {
    String? hint,
    int lines = 1,
    bool secret = false,
    int? length,
    TextInputType? type,
    ValueChanged<String>? onChange,
  }) {
    return TextField(
      controller: field(key),
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        alignLabelWithHint: true,
        counterText: '',
      ),
      keyboardType: type,
      maxLines: lines,
      obscureText: secret,
      maxLength: length,
      autocorrect: false,
      enableSuggestions: !secret,
      onChanged: onChange,
    );
  }

  Widget heading(String s, String sub) =>
      stack([title(s, size: 25), txt(sub, color: grey)], gap: 4);
  Widget copyLine(String s) => Row(
    children: [
      Expanded(
        child: SelectableText(
          s,
          style: const TextStyle(fontSize: 13, color: pine),
        ),
      ),
      IconButton(
        tooltip: '复制',
        onPressed: () => copy(s),
        icon: const Icon(Icons.copy_rounded, size: 18),
      ),
    ],
  );
  Widget check(String label, bool yes, ValueChanged<bool> set) =>
      CheckboxListTile(
        contentPadding: EdgeInsets.zero,
        value: yes,
        onChanged: (v) => change(() => set(v == true)),
        title: txt(label, size: 13),
        controlAffinity: ListTileControlAffinity.leading,
      );

  List<String> get pages => menus.keys
      .where(
        (p) => switch (p) {
          '管理员中心' => admin,
          '组织方工作台' || '人员名册' => manage,
          '我的参与' || '我的选票' => me.isNotEmpty,
          _ => true,
        },
      )
      .toList();
  Widget get brand => Row(
    children: [
      Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: pine,
          borderRadius: BorderRadius.circular(13),
        ),
        child: const Icon(Icons.how_to_vote_rounded, color: lime, size: 25),
      ),
      const SizedBox(width: 10),
      title('ChainVote', size: 21),
    ],
  );
  Widget side() => Material(
    color: Colors.white,
    child: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 6),
            child: brand,
          ),
          for (final p in pages)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: ListTile(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                selectedTileColor: sage,
                selected: page == p,
                leading: Icon(menus[p], size: 22),
                title: txt(
                  p == '我的账户' && me.isEmpty
                      ? '登录 / 注册'
                      : p == '自助报名' && admin
                      ? '预报名审核'
                      : p,
                ),
                onTap: () {
                  scaffold.currentState?.closeDrawer();
                  go(p);
                },
              ),
            ),
          const Divider(),
          ListTile(
            leading: const Icon(Icons.qr_code_scanner),
            title: txt('识别报名链接'),
            onTap: () {
              scaffold.currentState?.closeDrawer();
              scan();
            },
          ),
          txt('  ChainVote   /   2.0.0', size: 12, color: grey),
        ],
      ),
    ),
  );
  void scan() async {
    final payload = await showDialog<String>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('打开投票或报名'),
        content: SizedBox(
          width: 390,
          child: stack([
            input('link', '活动编号或 ChainVote 链接'),
            if (Platform.isAndroid)
              primary('扫描二维码', () async {
                final result = await Navigator.push<String>(
                  c,
                  MaterialPageRoute(builder: (_) => const Scanner()),
                );
                if (result != null && c.mounted) Navigator.pop(c, result);
              }, Icons.qr_code_scanner),
          ]),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('取消'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, val('link')),
            child: const Text('打开'),
          ),
        ],
      ),
    );
    if (payload == null || !mounted) return;
    final uri = Uri.tryParse(payload);
    if (int.tryParse(payload) == null &&
        (uri == null || uri.originOrNull != origin || uri.path != '/')) {
      notify('仅支持本站链接或活动编号');
      return;
    }
    final id =
        int.tryParse(payload) ??
        int.tryParse(uri?.queryParameters['election'] ?? '');
    if (id != null && id > 0) {
      open(id);
    } else if (uri?.queryParameters['apply'] == '1') {
      go('自助报名');
    } else {
      notify('请检查活动编号');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (locked)
      return Scaffold(
        body: Center(
          child: panel([
            title('会话已锁定'),
            primary('验证并继续', unlockDevice),
            ghost('退出登录', logout),
          ]),
        ),
      );
    final tabs = ['投票广场', '自助报名', '公开核验', '我的账户'];
    final wide = desktop;
    return Listener(
      onPointerDown: (_) => touch = DateTime.now(),
      child: PopScope(
        canPop: page == '投票广场' && busy.isEmpty,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) go(page == '投票详情' ? backPage : '投票广场');
        },
        child: Stack(
          children: [
            Scaffold(
              key: scaffold,
              drawer: wide ? null : Drawer(child: side()),
              bottomNavigationBar: wide
                  ? null
                  : NavigationBar(
                      selectedIndex: max(0, tabs.indexOf(page)),
                      indicatorColor: sage,
                      height: 68,
                      onDestinationSelected: (i) => go(tabs[i]),
                      destinations: [
                        for (final p in tabs)
                          NavigationDestination(
                            icon: Icon(menus[p]),
                            label: p.substring(2) == '账户'
                                ? '账户'
                                : p == '投票广场'
                                ? '广场'
                                : p == '公开核验'
                                ? '核验'
                                : '报名',
                          ),
                      ],
                    ),
              body: Row(
                children: [
                  if (wide) SizedBox(width: 214, child: side()),
                  Expanded(
                    child: SafeArea(
                      child: Column(
                        children: [
                          Material(
                            color: Colors.white,
                            child: Padding(
                              padding: EdgeInsets.symmetric(
                                horizontal: wide ? 24 : 6,
                                vertical: 7,
                              ),
                              child: Row(
                                children: [
                                  if (!wide)
                                    IconButton(
                                      onPressed: () =>
                                          scaffold.currentState?.openDrawer(),
                                      icon: const Icon(Icons.menu_rounded),
                                    ),
                                  Expanded(
                                    child: title(
                                      wide ? page : 'ChainVote',
                                      size: 18,
                                    ),
                                  ),
                                  if (wide)
                                    chip(
                                      connected
                                          ? '●  Conflux eSpace   /   测试网 71'
                                          : loading
                                          ? '同步中'
                                          : '离线快照',
                                    ),
                                  IconButton(
                                    tooltip: '刷新',
                                    onPressed: reload,
                                    icon: const Icon(Icons.refresh_rounded),
                                  ),
                                  if (!wide)
                                    IconButton(
                                      tooltip: '扫码',
                                      onPressed: scan,
                                      icon: const Icon(
                                        Icons.qr_code_scanner_rounded,
                                      ),
                                    ),
                                  TextButton(
                                    onPressed: () => go('我的账户'),
                                    child: Text(
                                      me.isEmpty
                                          ? '登录'
                                          : admin
                                          ? '管理员'
                                          : org
                                          ? '组织方'
                                          : short(me),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          if (loading)
                            const LinearProgressIndicator(minHeight: 2),
                          if (error.isNotEmpty)
                            Material(
                              color: const Color(0xffffeee6),
                              child: Row(
                                children: [
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: txt(
                                      error,
                                      color: const Color(0xff8b3721),
                                      size: 13,
                                    ),
                                  ),
                                  IconButton(
                                    onPressed: () => change(() => error = ''),
                                    icon: const Icon(Icons.close),
                                  ),
                                ],
                              ),
                            ),
                          Expanded(
                            child: ListView(
                              controller: scroll,
                              padding: EdgeInsets.all(wide ? 28 : 15),
                              children: [
                                Center(
                                  child: ConstrainedBox(
                                    constraints: BoxConstraints(
                                      maxWidth: page == '我的账户' && me.isEmpty
                                          ? 510
                                          : 1120,
                                    ),
                                    child: storage == null
                                        ? const Center(
                                            child: CircularProgressIndicator(),
                                          )
                                        : content(),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (busy.isNotEmpty) ...[
              const ModalBarrier(dismissible: false, color: Color(0x55122f27)),
              Center(
                child: Material(
                  color: Colors.transparent,
                  child: SizedBox(
                    width: 292,
                    child: panel([
                      LinearProgressIndicator(value: progress),
                      txt(busy),
                    ]),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget content() => switch (page) {
    '我的账户' => me.isEmpty ? loginForm() : accountView(),
    '投票详情' => detail(),
    '自助报名' => stack([
      heading('自助报名', '可先预报名，也可以选择下方活动单独申请。'),
      applyView(),
      for (final p in polls.where((e) => e.open)) card(p),
    ]),
    '我的参与' => stack([
      heading(page, '按当前地址查询各场已发布活动的资格。'),
      if (participation.isEmpty) txt('暂无已加载的参与信息'),
      for (final p in polls.where((e) => participation.containsKey(e.id)))
        card(p, info: participation[p.id]),
      more(),
    ]),
    '我的选票' => receiptView(),
    '公开核验' => auditView(),
    '管理员中心' => adminView(),
    '组织方工作台' => organizerView(),
    '人员名册' => rosterView(),
    '系统信息' => stack([
      heading('系统信息', 'ChainVote 2.0.0 · Flutter'),
      panel([
        title('Conflux eSpace 测试网 · 71'),
        txt(connected ? '合约字节码已校验' : '等待网络校验'),
        copyLine(chain.address),
        txt('合约部署区块 #${chain.first}'),
        copyLine(chain.endpoints.first),
        txt('云端服务 · Cloudflare D1'),
        copyLine(origin),
        primary('在浏览器中查看合约', () => link('$explorer/address/${chain.address}')),
        ghost('查看客户端下载与更新', () => link('$origin/download/')),
        ghost(
          '开源许可',
          () => showLicensePage(
            context: context,
            applicationName: 'ChainVote',
            applicationVersion: '2.0.0',
          ),
        ),
      ]),
    ]),
    '使用指南' => stack([
      heading('使用指南', '公开投票 · 每场每个合资格地址一票'),
      panel([
        title('01   登录与备份'),
        txt('用原有云端账号登录，或从旧版导出加密 JSON 再导入。仅原设备上的本机账户不会自动同步。密码遗失无法找回。'),
        title('02   报名与投票'),
        txt('提交预报名或扫描活动报名码。审核通过、登记上链并发布后，在投票时间内确认选项。签名需要测试 CFX。地址和选项公开，不能撤回。'),
        title('03   创建与核验'),
        txt('组织方提前创建草稿并分享报名码。审核申请、登记资格，核对名单后发布。任何人可从公开核验页面复算票数。'),
        title('04   设备与网络'),
        txt('支持离线查看最近的公开列表。请联网操作，发送不确定时先查看我的账户中的回执。MetaMask 用户可在外部钱包浏览器使用原网站。'),
        ghost('打开原网站', () => link('$origin/')),
      ]),
    ]),
    _ => home(),
  };
  Widget more() => limit < total
      ? ghost('继续加载（已加载 ${polls.length} / $total）', () {
          limit += 24;
          refresh();
        })
      : const SizedBox.shrink();
  Widget home() {
    final cards = polls
        .where(
          (p) =>
              (filter == '全部' || filter == phases[p.phase]) &&
              p.title.toLowerCase().contains(val('query').toLowerCase()),
        )
        .toList();
    final stats = ['全部活动', '进行中', '有效选票'];
    final numbers = [
      total,
      polls.where((p) => p.phase == 2).length,
      polls.fold<int>(0, (a, p) => a + p.total),
    ];
    return stack([
      panel(
        [
          Row(
            children: [
              Expanded(
                child: title(
                  '校园投票广场',
                  color: Colors.white,
                  size: desktop ? 27 : 21,
                ),
              ),
              chip(
                connected
                    ? '●  链上同步'
                    : loading
                    ? '同步中'
                    : '本机快照',
                bg: lime,
              ),
            ],
          ),
          txt(
            'Conflux eSpace   /   测试网 71   ·   ${snapshot > 0 ? '区块 #$snapshot' : '连接节点中'}',
            color: const Color(0xffbfdbce),
            size: 13,
          ),
          Row(
            children: [
              for (int i = 0; i < 3; i++)
                Expanded(
                  child: stack([
                    txt(stats[i], color: Colors.white70, size: 13),
                    title(
                      snapshot == 0 ? '—' : '${numbers[i]}',
                      color: i == 1 ? lime : Colors.white,
                      size: 27,
                    ),
                  ], gap: 2),
                ),
            ],
          ),
        ],
        color: pine,
        pad: desktop ? 26 : 19,
      ),
      if (!connected && snapshot > 0) txt('当前展示上次读取的快照，状态可能已变化。'),
      if (polls.length < total) txt('搜索和选票数仅统计已加载的活动。'),
      Row(
        children: [
          Expanded(child: input('query', '搜索投票标题', onChange: (_) => change())),
          const SizedBox(width: 12),
          primary(org ? '创建投票' : '自助报名', () => go(org ? '组织方工作台' : '自助报名')),
        ],
      ),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          spacing: 7,
          children: [
            for (final s in ['全部', '进行中', '待开始', '已结束', '草稿'])
              ChoiceChip(
                showCheckmark: false,
                label: Text(s),
                selected: s == filter,
                onSelected: (_) => change(() => filter = s),
              ),
          ],
        ),
      ),
      if (cards.isEmpty)
        panel([txt(loading ? '正在读取链上活动…' : '暂无匹配的活动'), ghost('打开活动链接', scan)])
      else
        LayoutBuilder(
          builder: (ctx, box) {
            final n = box.maxWidth >= 960
                ? 3
                : box.maxWidth >= 645
                ? 2
                : 1;
            return Wrap(
              spacing: 14,
              runSpacing: 14,
              children: [
                for (final p in cards)
                  SizedBox(
                    width: (box.maxWidth - 14 * (n - 1)) / n,
                    child: card(p),
                  ),
              ],
            );
          },
        ),
      more(),
    ]);
  }

  Widget card(Poll p, {Data? info}) => panel([
    Row(
      children: [
        txt('活动 #${p.id.toString().padLeft(3, '0')}', size: 13, color: grey),
        const Spacer(),
        chip(
          phases[p.phase],
          bg: p.phase == 2
              ? lime
              : p.phase == 3
              ? paper
              : sage,
        ),
      ],
    ),
    Text(
      p.title,
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      style: const TextStyle(
        color: ink,
        fontSize: 18,
        fontWeight: FontWeight.w700,
      ),
    ),
    Text(
      p.text,
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      style: const TextStyle(color: grey, fontSize: 13, height: 1.6),
    ),
    if (info != null)
      txt(
        info['voted']
            ? '已投票'
            : info['allowed']
            ? '已获本场资格'
            : '未获本场资格',
        color: pine,
      ),
    txt('截止  ${date(p.end)}', size: 13, color: grey),
    LinearProgressIndicator(
      value: p.count == 0 ? 0 : p.total / p.count,
      minHeight: 5,
      borderRadius: BorderRadius.circular(7),
      backgroundColor: sage,
    ),
    Row(
      children: [
        Expanded(child: txt('${p.total} 票 / ${p.count} 人', size: 13)),
        ghost(
          p.phase == 2
              ? '参与投票'
              : p.open
              ? '报名 / 审核'
              : '查看详情',
          () => open(p.id),
        ),
      ],
    ),
  ], pad: 17);

  List<Data> get locals => [
    for (final s in storage?.getStringList('local-wallets') ?? <String>[])
      jsonDecode(s) as Data,
  ];
  Future<void> pickBackup() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['json'],
      allowMultiple: false,
    );
    if (result == null) return;
    final f = result.files.single;
    if (f.size > 131072 || f.path == null) fail('请选择小于 128 KB 的加密钱包文件');
    final data = jsonDecode(await File(f.path!).readAsString()) as Data;
    final k = checkedStore(data);
    change(() {
      imported = {'keystore': k, 'address': '0x${k['address']}'};
      field('name').text = (data['label'] ?? '导入账户').toString();
    });
  }

  Future<void> login() async {
    final password = field('password').text;
    if (['注册', '创建'].contains(mode) && password != field('repeat').text)
      fail('两次密码不一致');
    if (['导入', '绑定'].contains(mode) && imported == null) fail('请先选择加密钱包');
    if (mode == '创建' && val('name').isEmpty) fail('请填写本机账户名称');
    final a = await access(
      mode,
      val('name'),
      password,
      backup: ['绑定', '导入'].contains(mode) ? imported : null,
    );
    if (['导入', '创建'].contains(mode)) {
      final records = locals;
      if (!records.any((item) => item['address'] == a.address)) {
        if (!await storage!.setStringList('local-wallets', [
          ...records.map(jsonEncode),
          jsonEncode(a.backup),
        ]))
          fail('无法保存本机加密账户');
      }
      try {
        await a.authorize();
      } catch (_) {
        notify('本机钱包已解锁，云端验证暂未完成');
      }
    }
    final dest = returnPage, id = returnId;
    account = a;
    epoch++;
    touch = DateTime.now();
    resetFields();
    imported = null;
    returnPage = null;
    returnId = null;
    try {
      if (online) {
        profile = (await a.request('profile'))['displayName'];
        field('nick').text = profile;
      }
      await roles();
      if (id != null) {
        await details(id);
      } else if (dest == '自助报名') {
        page = '自助报名';
        await loadApps();
      }
    } catch (e) {
      showError(e);
    }
    change();
    top();
  }

  Widget loginForm() => stack([
    panel([
      actions([
        const Icon(Icons.how_to_vote_rounded, color: lime, size: 34),
        title('ChainVote', color: Colors.white, size: 24),
      ]),
      txt(
        returnPage == null ? '校园投票  ·  使用与网页版相同的账号' : '身份验证后返回$returnPage',
        color: Colors.white,
      ),
    ], color: pine),
    panel([
      actions([
        for (final m in ['登录', '注册', '导入', '创建', '绑定'])
          ChoiceChip(
            label: Text(m == '创建' ? '本机创建' : m),
            selected: mode == m,
            showCheckmark: false,
            onSelected: (_) => change(() {
              mode = m;
              field('password').clear();
              field('repeat').clear();
              error = '';
            }),
          ),
      ]),
      title(
        {
          '登录': '欢迎回来',
          '注册': '注册云端账号',
          '导入': '解锁原有钱包',
          '创建': '创建本机钱包',
          '绑定': '绑定已有钱包',
        }[mode]!,
      ),
      if (['导入', '绑定'].contains(mode)) ...[
        txt('选择本机账户或从旧客户端导出的加密 JSON 文件。绑定后保留原钱包地址。', color: grey),
        for (final a in locals)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.wallet_outlined),
            title: Text(a['label']),
            subtitle: Text(short(a['address'])),
            onTap: () => change(() {
              imported = a;
              field('name').text = a['label'];
            }),
          ),
        ghost('选择加密备份', () => perform('读取钱包', pickBackup)),
        if (imported != null) copyLine(imported!['address']),
      ],
      input(
        'name',
        mode == '创建' || mode == '导入' ? '本机显示名称' : '用户名',
        hint: '汉字、字母、数字、_ 或 -',
        length: 24,
      ),
      input(
        'password',
        mode == '绑定' || mode == '导入' ? '原钱包密码' : '密码',
        secret: true,
        length: 256,
      ),
      if (['注册', '创建'].contains(mode))
        input('repeat', '再次输入密码', secret: true, length: 256),
      if (mode != '登录')
        txt(
          '密码至少 12 位。请保存加密备份和原密码，平台无法代为重置。${mode == '创建'
              ? '本机账户仅保存在此设备。'
              : mode == '导入'
              ? '导入后仅在此设备保存加密备份。'
              : '云端保存加密钱包，签名在设备完成。'}',
          color: grey,
          size: 13,
        ),
      primary(
        {
          '登录': '登录',
          '绑定': '绑定并登录',
          '创建': '创建并解锁',
          '导入': '导入并解锁',
          '注册': '注册并登录',
        }[mode]!,
        () => perform('验证钱包身份，请稍候…', login),
        Icons.lock_open,
      ),
      ghost('用外部浏览器打开 MetaMask 登录页', () => link('$origin/?account=login')),
      txt('MetaMask 需在支持钱包的浏览器内操作，登录状态不会传给客户端。', size: 12, color: grey),
    ]),
  ]);
  Widget reauth() => primary(
    '签名验证身份',
    () => perform('验证账号', () async {
      if (!await agree('验证钱包', '用当前地址签名登录云端，不会产生交易或费用。')) return;
      await account!.authorize();
      if (page == '人员名册') {
        await loadRoster();
      } else if (page == '自助报名' || page == '投票详情') {
        await loadApps();
      }
    }),
  );
  Future<void> recover() async {
    final v = storage!.getString(journal);
    final r = v == null ? null : jsonDecode(v);
    final hash = r?['hash'] ?? val('hash');
    final data = await chain.receipt(hash, me, r?['expected'] ?? '');
    if (data == null) fail('暂未查到回执，请稍后重试');
    if (v != null) {
      await storage!.remove(journal);
      await storage!.setString('last-${chain.address}-$me', hash);
    }
    await saveJson('ChainVote-transaction', data);
    notify(number(data['status']) == 1 ? '交易已确认' : '交易执行失败');
  }

  Widget accountView() {
    final pend = storage!.getString(journal),
        last = storage!.getString('last-${chain.address}-$me');
    return stack([
      panel([
        actions([
          title(account!.name, size: 24),
          chip(
            admin
                ? '管理员'
                : org
                ? '组织方'
                : '投票者',
          ),
          chip(online ? '已验证' : '本机钱包'),
        ]),
        copyLine(me),
        txt('可用余额    $balance 测试 CFX', color: pine),
        actions([
          ghost('刷新身份与余额', reload),
          ghost('领取测试 CFX', () => link('https://efaucet.confluxnetwork.org/')),
          ghost(
            '导出加密备份',
            () => perform(
              '保存钱包',
              () => saveJson('ChainVote-$me', account!.backup),
            ),
          ),
        ]),
        if (!online) reauth(),
        input('nick', '资料昵称', length: 40),
        actions([
          primary(
            '保存昵称',
            !online
                ? null
                : () => perform('保存资料', () async {
                    final p = await account!.request(
                      'profile',
                      body: {'displayName': val('nick')},
                      method: 'PUT',
                    );
                    profile = p['displayName'];
                    notify('昵称已更新');
                  }),
          ),
          ghost('退出登录', logout),
        ]),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: deviceLock,
          title: txt(
            Platform.isWindows ? '使用 Windows Hello 锁定会话' : '使用指纹或设备验证锁定会话',
          ),
          subtitle: txt('本次会话切到后台后需验证，闲置 10 分钟退出。', size: 12, color: grey),
          onChanged: (v) => perform('设备身份验证', () async {
            if (!v) {
              deviceLock = false;
              return;
            }
            if (!await LocalAuthentication().isDeviceSupported())
              fail('当前设备尚未配置身份验证');
            deviceLock = await LocalAuthentication().authenticate(
              localizedReason: '启用本次会话锁定',
            );
          }),
        ),
        if (deviceLock) ghost('立即锁定', () => change(() => locked = true)),
      ]),
      panel([
        title('交易恢复'),
        if (last != null) ...[txt('最近确认的交易'), copyLine(last)],
        if (pend != null) ...[
          txt('待核对的交易，请先查收据再提交新操作。'),
          copyLine(jsonDecode(pend)['hash']),
        ] else
          input('hash', '交易哈希'),
        actions([
          primary('核对并保存回执', () => perform('查询交易', recover)),
          if (pend != null)
            ghost(
              '停止跟踪',
              () => perform('核对记录', () async {
                if (await agree('停止跟踪', '停止跟踪不会撤销交易。请先确认链上结果，避免重复发送。'))
                  await storage!.remove(journal);
              }),
            ),
        ]),
      ]),
      for (final name in [
        '我的参与',
        '我的选票',
        if (manage) '组织方工作台',
        if (manage) '人员名册',
        if (admin) '管理员中心',
      ])
        panel([
          ListTile(
            leading: Icon(menus[name]),
            title: Text(name),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => go(name),
          ),
        ], pad: 4),
    ]);
  }

  Future<void> loadRights() async {
    final a = me, b = await chain.height();
    final entries = <int, Data>{};
    for (final p in polls.where((p) => p.phase != 0)) {
      entries[p.id] = await chain.rights(p.id, a, b);
    }
    if (a == me) participation = entries;
  }

  Future<void> loadReceipts() async {
    final a = me;
    final logs = await chain.events(
      'VoteCast',
      await chain.height(),
      voter: a,
      progress: meter,
    );
    if (a != me) return;
    receipts = [
      for (final row in logs.reversed)
        {
          'chainId': 71,
          'contract': chain.address,
          'electionId': row['args'][0],
          'voter': a,
          'optionId': row['args'][2],
          'timestamp': row['args'][3],
          'blockNumber': row['blockNumber'],
          'logIndex': row['logIndex'],
          'transactionHash': row['transactionHash'],
        },
    ];
  }

  Widget receiptView() => stack([
    heading(page, '按本次登录地址扫描 VoteCast 事件，可在链上复核。'),
    if (receipts.isEmpty) panel([txt('暂无已读取的选票'), ghost('重新查询', reload)]),
    for (final r in receipts)
      panel([
        title('活动 #${r['electionId']} · 选项 ${r['optionId'] + 1}'),
        txt('${date(r['timestamp'])}   区块 #${r['blockNumber']}'),
        copyLine(r['transactionHash']),
        actions([
          ghost('查看活动', () => open(r['electionId'])),
          ghost(
            '下载回执',
            () => perform(
              '保存回执',
              () => saveJson("vote-receipt-${r['electionId']}", r),
            ),
          ),
          ghost('浏览器核对', () => link('$explorer/tx/${r['transactionHash']}')),
        ]),
      ]),
  ]);
  Widget auditView() {
    final a = report;
    return stack([
      heading('公开核验', '在同一区块复算事件、选项票数和说明哈希，无需登录。'),
      panel([
        input('audit', '活动编号', type: TextInputType.number),
        primary(
          '开始核验',
          () => perform('复算链上事件…', () async {
            final id = int.tryParse(val('audit')) ?? 0;
            if (id < 1) fail('请输入正确的活动编号');
            change(() => report = null);
            report = await chain.audit(id, meter);
          }),
          Icons.verified_outlined,
        ),
      ]),
      if (a != null) ...[
        panel([
          title('#${a['electionId']}  ${a['title']}'),
          chip(a['ok'] ? '核验通过' : '存在异常'),
          txt(
            '合约 ${a['chainTotal']} 票   ·   事件 ${a['eventTotal']} 票   ·   独立地址 ${a['uniqueVoters']}',
          ),
          for (final err in a['errors']) txt(err, color: Colors.red),
          for (int i = 0; i < a['options'].length; i++)
            txt('${a['options'][i]}   ${a['counts'][i]} 票'),
          txt('区块 #${a['snapshotBlock']}'),
          copyLine(a['snapshotHash']),
          primary(
            '导出核验报告',
            () =>
                perform('保存报告', () => saveJson('audit-${a['electionId']}', a)),
          ),
        ]),
        for (final r in a['logs'])
          panel([
            title(a['options'][r['optionId']]),
            copyLine(r['voter']),
            txt(date(r['timestamp'])),
            ghost('查看交易', () => link('$explorer/tx/${r['transactionHash']}')),
          ]),
      ],
    ]);
  }

  String appPath(int id, bool reviewer) =>
      'roster?resource=applications&electionId=$id&view=${reviewer ? 'review' : 'mine'}';
  Future<void> loadApps() async {
    final user = account!, id = eid, kind = review;
    final data = await user.request(appPath(id, kind));
    if (user != account ||
        eid != id ||
        review != kind ||
        data['election'] != id)
      return;
    applications = data;
    if (data['application'] != null) {
      field('applicant').text = data['application']['name'];
      field('class').text = data['application']['className'];
    }
  }

  Future<void> appAction(
    String action, {
    Data? person,
  }) => perform('保存申请信息', () async {
    final user = account!, id = eid, kind = review;
    final labels = {
      'approve': '通过',
      'reject': '退回',
      'withdraw': '撤回',
      'apply': '申请',
    };
    if (action == 'apply' && (!consent || val('applicant').isEmpty))
      fail('请填写姓名或称呼，并确认用途');
    if (action != 'apply' &&
        !await agree(
          '${labels[action]}申请',
          action == 'withdraw'
              ? '删除报名资料不会撤销已登记的链上资格。'
              : '${person!['name']} · ${person['className']}\n${person['address']}\n${action == 'reject' ? val('note') : '通过后仍需登记上链。'}',
        ))
      return;
    await user.request(
      appPath(id, kind),
      body: {
        'action': action,
        if (person != null) 'version': person['version'],
        if (kind) 'address': person!['address'],
        if (action == 'reject') 'note': val('note'),
        if (action == 'apply') ...{
          'name': val('applicant'),
          'className': val('class'),
          'consent': true,
        },
      },
    );
    consent = false;
    field('note').clear();
    if (action == 'withdraw') {
      field('applicant').clear();
      field('class').clear();
    }
    await loadApps();
    notify('已${labels[action]}');
  });
  String signupURL(int id) =>
      '$origin/?apply=1${id == 0 ? '' : '&election=$id'}';
  void showCode(int id) {
    final url = signupURL(id);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(id == 0 ? '校园预报名' : '活动 #$id 报名码'),
        content: SizedBox(
          width: 300,
          child: SingleChildScrollView(
            child: stack([
              Center(
                child: QrImageView(
                  data: url,
                  size: 235,
                  backgroundColor: Colors.white,
                ),
              ),
              copyLine(url),
              ghost('保存二维码', () async {
                try {
                  final recorder = ui.PictureRecorder();
                  final canvas = Canvas(recorder);
                  canvas.drawColor(Colors.white, BlendMode.src);
                  canvas.translate(50, 50);
                  QrPainter(
                    data: url,
                    version: QrVersions.auto,
                  ).paint(canvas, const Size.square(600));
                  final img = await recorder.endRecording().toImage(700, 700);
                  final bytes = await img.toByteData(
                    format: ui.ImageByteFormat.png,
                  );
                  img.dispose();
                  if (ctx.mounted) Navigator.pop(ctx);
                  await save('ChainVote-$id.png', bytes!.buffer.asUint8List());
                } catch (e) {
                  notify('未能保存二维码');
                }
              }),
            ]),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('关闭'),
          ),
        ],
      ),
    );
  }

  Widget applyView() {
    final id = eid, data = applications;
    final Data? a = data?['application'];
    final verified =
        (data?['eligible'] == true || id != 0 && rights?['allowed'] == true);
    final headingText = id == 0
        ? (review ? '预报名审核' : '校园预报名')
        : (review ? '本场资格审核' : '申请本场投票资格');
    return panel([
      actions([
        title(headingText),
        ghost('报名二维码', () => showCode(id)),
        if (id == 0)
          IconButton(
            tooltip: '扫码或粘贴链接',
            icon: const Icon(Icons.qr_code_scanner),
            onPressed: scan,
          ),
      ]),
      txt(
        id == 0
            ? '预报名由平台管理员审核，用于管理员创建的活动。其他活动请扫描专属码。'
            : '名单在发布或到达开始时间后关闭。审核通过后仍需组织方登记上链。',
        color: grey,
      ),
      if (me.isEmpty)
        primary('登录 / 注册', () => go('我的账户'))
      else if (!online)
        reauth()
      else ...[
        copyLine(me),
        ghost('刷新报名状态', () => perform('查询进度', loadApps)),
        if (data != null && review) ...[
          txt('共 ${data['applications'].length} 条申请，请逐一核对身份。'),
          input('note', '退回原因（选填）', length: 100),
          for (final Data r in data['applications']) ...[
            const Divider(),
            title('${r['name']}   ${r['className']}', size: 16),
            copyLine(r['address']),
            if (r['note'] != '') txt(r['note']),
            if (members?.contains(r['address']) == true)
              chip('已登记上链')
            else if (r['status'] == 'pending')
              actions([
                primary('通过', () => appAction('approve', person: r)),
                ghost('退回', () => appAction('reject', person: r)),
              ])
            else if (r['status'] == 'rejected')
              chip('已退回')
            else
              actions([
                chip(r['election'] == 0 ? '预报名通过' : '审核通过'),
                if (id > 0)
                  ghost(
                    '登记上链',
                    () => perform('核对申请与资格', () async {
                      await eligibility([r['address']], true, person: r);
                    }),
                  ),
              ]),
          ],
        ] else if (data != null) ...[
          if (verified)
            chip('已登记上链')
          else if (a != null)
            chip(
              {
                'pending': '待审核',
                'approved': '审核通过，等待登记上链',
                'rejected': '已退回',
              }[a['status']]!,
            ),
          if (a != null) ...[
            txt('${a['name']} · ${a['className']}  ${a['note']}'),
            ghost('撤回并删除报名资料', () => appAction('withdraw', person: a)),
          ],
          if (!verified &&
              data['open'] &&
              (a == null || a['status'] == 'rejected')) ...[
            input('applicant', '姓名或约定称呼', length: 40),
            input('class', '班级或分组（选填）', length: 60),
            check(
              '我同意将称呼、班级和地址保存在平台数据库供审核。登记后钱包地址和选票公开，姓名和班级不上链。',
              consent,
              (v) => consent = v,
            ),
            primary(
              a == null ? '提交申请' : '重新提交',
              () => appAction('apply', person: a),
            ),
          ],
          if (id == 0)
            for (final Data r in data['history'] ?? [])
              actions([
                ghost('活动 #${r['election']}', () => open(r['election'])),
                ghost(
                  '删除资料',
                  () => perform('删除资料', () async {
                    if (!await agree('确认删除', '已登记上链的资格不会撤销')) return;
                    await account!.request(
                      appPath(r['election'], false),
                      body: {'action': 'withdraw', 'version': r['version']},
                    );
                    await loadApps();
                  }),
                ),
              ]),
        ],
      ],
    ]);
  }

  Future<Data> transact(
    String method,
    List args,
    String expected,
    String reason, {
    Future<void> Function()? validate,
  }) async {
    final a = account!;
    signing = true;
    try {
      final receipt = await chain.send(
        a,
        method,
        args,
        expected,
        (cap) => agree(
          '确认链上操作',
          '$reason\n\n网络  Conflux eSpace 测试网 71\n签名地址  $me\n${method == 'deploy' ? '部署新的备用合约' : '合约  ${chain.address}'}\n费用上限  $cap 测试 CFX\n\n操作确认后无法撤销。',
          '确认并签名',
        ),
        () => account == a && !locked,
        storage!,
        validate: validate,
      );
      notify('交易已确认，区块 #${number(receipt['blockNumber'])}');
      return receipt;
    } finally {
      signing = false;
    }
  }

  Future<void> vote() async {
    final p = selected!, option = choice!;
    await transact(
      'vote',
      [BigInt.from(p.id), BigInt.from(option)],
      'VoteCast',
      '${p.title}\n我的选择：${p.options[option]}\n选项与地址将永久公开。',
      validate: () async {
        final fresh = await chain.rights(p.id, me);
        if (!fresh['allowed'] ||
            fresh['voted'] ||
            number(await chain.one('getPhase', [BigInt.from(p.id)])) != 2)
          fail('活动或资格已变化，请刷新核对');
      },
    );
    await details(p.id);
    await refresh();
  }

  Widget detail() {
    final p = selected!, r = rights;
    final voted = r?['voted'] == true,
        allowed = r?['allowed'] == true,
        can = p.phase == 2 && allowed && !voted;
    final rem = 'remind-$me-${p.id}';
    return stack([
      actions([
        ghost('返回', () => go(backPage)),
        chip('活动 #${p.id}  ·  ${phases[p.phase]}'),
        ghost('复制链接', () => copy('$origin/?election=${p.id}')),
      ]),
      heading(p.title, p.text),
      if (p.open) applyView(),
      if (p.open && creator) manageDraft(p),
      panel([
        title('投票选项'),
        txt('有效票 ${p.total} / 合资格地址 ${p.count}', color: grey),
        for (int i = 0; i < p.options.length; i++)
          InkWell(
            onTap: can ? () => change(() => choice = i) : null,
            child: panel(
              [
                Row(
                  children: [
                    if (can)
                      Icon(
                        choice == i
                            ? Icons.radio_button_checked
                            : Icons.radio_button_off,
                        color: pine,
                      ),
                    const SizedBox(width: 6),
                    Expanded(child: title(p.options[i], size: 16)),
                    txt('${p.counts[i]} 票'),
                  ],
                ),
                LinearProgressIndicator(
                  value: p.total == 0 ? 0 : p.counts[i] / p.total,
                  minHeight: 5,
                  backgroundColor: Colors.white,
                ),
              ],
              color: choice == i ? lime : sage,
              pad: 14,
            ),
          ),
        if (me.isEmpty)
          primary('登录查看投票资格', () => go('我的账户'))
        else if (voted)
          txt('已投票 · ${p.options[r!['choice']]}')
        else if (can) ...[
          check('我确认本次选择。钱包地址和选项将公开上链，投票后不能修改或撤销。', voteOk, (v) => voteOk = v),
          primary(
            '签名并提交选票',
            choice != null && voteOk ? () => perform('正在核对并提交选票', vote) : null,
          ),
        ] else
          txt(
            p.phase == 3
                ? '本场已结束'
                : allowed
                ? '已获资格，请等待活动开始'
                : '尚未获得本场资格',
          ),
        ghost('独立核验本场结果', () {
          field('audit').text = '${p.id}';
          report = null;
          go('公开核验');
        }),
      ]),
      panel([
        title('活动信息'),
        txt('开始   ${date(p.start)}\n截止   ${date(p.end)}'),
        txt('组织方'),
        copyLine(p.owner),
        txt('说明哈希'),
        copyLine(p.json['hash']),
        if (me.isNotEmpty && p.phase != 3)
          check(
            '在应用运行时提醒开始及截止前 10 分钟',
            storage!.getBool(rem) ?? false,
            (v) => storage!.setBool(rem, v),
          ),
      ]),
    ]);
  }

  Future<void> eligibility(
    List<String> values,
    bool add, {
    Data? person,
  }) async {
    final id = eid;
    if (!creator || selected?.open != true) fail('仅创建者可编辑开放的草稿');
    final addresses = values.map(validateAddress).toSet().toList();
    if (addresses.isEmpty) fail('请填写或勾选地址');
    final wallet = me;
    for (int i = 0; i < addresses.length; i += 150) {
      final group = addresses.skip(i).take(150).toList();
      final changed = <String>[];
      if (addresses.length == 1) {
        if (await chain.one('eligible', [BigInt.from(id), addr(group.first)]) ==
            add)
          fail('地址已是所选状态，请读取名单');
        changed.add(group.first);
      } else {
        final previous = await chain.members(id, progress: meter);
        changed.addAll(group.where((a) => previous.contains(a) != add));
      }
      if (changed.isEmpty) continue;
      await transact(
        'setEligibility',
        [BigInt.from(id), changed.map(addr).toList(), add],
        'EligibilityChanged',
        '活动 #$id · ${add ? '添加' : '移除'}资格 · 第 ${i ~/ 150 + 1} 批\n${changed.join('\n')}',
        validate: () async {
          if (eid != id || wallet != me || selected!.start <= now())
            fail('活动或账户已变化');
          if (person != null) {
            final fresh = await account!.request(appPath(id, true));
            if (fresh['open'] != true ||
                !(fresh['applications'] as List).any(
                  (v) =>
                      v['version'] == person['version'] &&
                      v['address'] == person['address'] &&
                      v['status'] == 'approved',
                ))
              fail('报名已变化，请重新核对');
          }
        },
      );
    }
    await details(id);
    members = await chain.members(id, progress: meter);
    await refresh();
  }

  Widget manageDraft(Poll p) => panel([
    title('发布前配置'),
    txt('先完成报名审核及链上登记。发布后名单、时间和选项永久冻结。未审核的申请不会自动加入。', color: grey),
    input('voters', '钱包地址，每行一个', lines: 3),
    actions([
      for (final add in [true, false])
        ghost(
          add ? '添加资格' : '移除资格',
          () => perform(
            '分批核对投票地址',
            () => eligibility(
              val(
                'voters',
              ).split(RegExp(r'[\s,，;；]+')).where((s) => s.isNotEmpty).toList(),
              add,
            ),
          ),
        ),
    ]),
    if (online)
      ghost('从我的人员名册选择', () => perform('读取名册', loadRoster))
    else
      reauth(),
    if (roster.isNotEmpty) ...[
      for (final r in roster)
        check(
          '${r['name']} · ${r['group']} · ${short(r['address'])}',
          checked.contains(r['address']),
          (v) {
            if (v) {
              checked.add(r['address']);
            } else {
              checked.remove(r['address']);
            }
          },
        ),
      primary(
        '登记勾选的地址',
        checked.isEmpty
            ? null
            : () => perform('核对人员', () async {
                final old = roster
                    .where((r) => checked.contains(r['address']))
                    .toList();
                await loadRoster();
                if (!old.every(
                  (x) => roster.any(
                    (v) => x['id'] == v['id'] && x['version'] == v['version'],
                  ),
                ))
                  fail('名册已变化，请重新选择');
                await eligibility(checked.toList(), true);
              }),
      ),
    ],
    ghost(
      '读取链上资格名单',
      () => perform('核对资格事件', () async {
        members = await chain.members(eid, progress: meter);
      }),
    ),
    if (members != null) ...[
      title('合资格地址 ${members!.length} 个', size: 16),
      for (final a in members!) copyLine(a),
    ],
    primary(
      '锁定规则并发布',
      members == null || members!.isEmpty
          ? null
          : () => perform('重新检查名单', () async {
              Future<void> verify() async {
                if (p.start <= now() ||
                    members!.join(',') !=
                        (await chain.members(p.id, progress: meter)).join(','))
                  fail('名单已变化或开始时间已过，请刷新核对');
              }

              await verify();
              await transact(
                'publishElection',
                [BigInt.from(p.id)],
                'ElectionPublished',
                '发布活动 #${p.id} · ${p.title}\n锁定 ${members!.length} 个合资格地址，未登记人员无法补报。',
                validate: verify,
              );
              await details(p.id);
              await refresh();
            }),
    ),
  ]);

  Future<void> pickTime(bool first) async {
    final original = first ? start : end;
    final day = await showDatePicker(
      context: context,
      initialDate: original,
      firstDate: DateTime.now().subtract(const Duration(days: 1)),
      lastDate: DateTime.now().add(const Duration(days: 3650)),
    );
    if (day == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(original),
    );
    if (time != null) {
      final value = DateTime(
        day.year,
        day.month,
        day.day,
        time.hour,
        time.minute,
      );
      change(() {
        if (first) {
          start = value;
        } else {
          end = value;
        }
      });
    }
  }

  Future<void> createPoll() async {
    final name = val('title'),
        desc = val('desc'),
        options = val(
          'options',
        ).split('\n').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
    final s = start.millisecondsSinceEpoch ~/ 1000,
        e = end.millisecondsSinceEpoch ~/ 1000;
    if (name.isEmpty ||
        desc.isEmpty ||
        utf8.encode(name).length > 240 ||
        utf8.encode(desc).length > 2400)
      fail('请填写有效的标题和说明');
    if (options.length < 2 ||
        options.length > 20 ||
        options.toSet().length != options.length ||
        options.any((x) => utf8.encode(x).length > 120))
      fail('请填写 2–20 项不同选项，每项最多 120 字节');
    if (s <= now() || s >= e) fail('请预留报名时间，并检查起止顺序');
    final receipt = await transact(
      'createElection',
      [name, desc, options, BigInt.from(s), BigInt.from(e)],
      'ElectionCreated',
      '创建草稿 · $name\n$desc\n${options.join(' / ')}\n${date(s)} 至 ${date(e)}',
      validate: () async {
        if (s <= now()) fail('开始时间已过');
      },
    );
    final event = chain.contract.event('ElectionCreated');
    final row = receipt['logs'].firstWhere(
      (r) => r['topics'].first == hx(event.signature),
    );
    final id = number(row['topics'][1]);
    for (final k in ['title', 'desc', 'options']) {
      field(k).clear();
    }
    await refresh();
    await details(id);
  }

  Widget organizerView() => stack([
    heading('组织方工作台', '创建草稿 → 分享报名码 → 审核登记 → 发布投票'),
    if (org)
      panel([
        title('新建投票'),
        input('title', '活动标题', length: 80),
        input('desc', '活动说明（公开上链，请勿填写隐私）', length: 800, lines: 3),
        input('options', '投票选项，每行一项', lines: 4),
        actions([
          ghost(
            '开始  ${date(start.millisecondsSinceEpoch ~/ 1000)}',
            () => pickTime(true),
          ),
          ghost(
            '截止  ${date(end.millisecondsSinceEpoch ~/ 1000)}',
            () => pickTime(false),
          ),
        ]),
        txt('本机时区 · 请为报名和审核预留时间。', color: grey, size: 13),
        primary('签名并创建草稿', () => perform('创建投票', createPoll)),
      ]),
    title('我创建的活动'),
    for (final p in polls.where((p) => p.owner == me)) card(p),
    more(),
  ]);
  Future<void> loadRoster() async {
    final owner = me;
    final id = page == '投票详情'
        ? eid
        : polls.where((p) => p.owner == me).firstOrNull?.id;
    final data = await account!.request(
      'roster${id == null ? '' : '?electionId=$id'}',
    );
    if (owner != me ||
        data['owner'] != me ||
        data['authority']['chainId'] != 71 ||
        data['authority']['contract'].toLowerCase() != chain.address)
      fail('名册身份不匹配');
    roster = List<Data>.from(data['people']);
  }

  String rosterPath(String identifier, [int? version]) {
    final id = polls.where((p) => p.owner == me).firstOrNull?.id;
    return 'roster${identifier.isEmpty ? '' : '/$identifier'}?${id == null ? '' : 'electionId=$id&'}${version == null ? '' : 'version=$version'}';
  }

  int? editVersion;
  void clearPerson() {
    editing = null;
    editVersion = null;
    for (final k in ['person', 'group', 'addr']) {
      field(k).clear();
    }
  }

  Widget rosterView() {
    final search = val('find').toLowerCase();
    return stack([
      heading('人员名册', '仅本人管理。名册与活动资格分开保存。'),
      if (!online)
        reauth()
      else ...[
        panel([
          title(editing == null ? '添加成员' : '编辑成员'),
          input('person', '姓名', length: 40),
          input('group', '分组（选填）', length: 60),
          input('addr', '钱包地址'),
          actions([
            primary(
              '保存成员',
              () => perform('保存名册', () async {
                if (val('person').isEmpty) fail('请填写姓名');
                await account!.request(
                  rosterPath(editing ?? ''),
                  method: editing == null ? 'POST' : 'PUT',
                  body: {
                    'name': val('person'),
                    'group': val('group'),
                    'address': validateAddress(val('addr')),
                    if (editVersion != null) 'version': editVersion,
                  },
                );
                clearPerson();
                await loadRoster();
              }),
            ),
            if (editing != null) ghost('取消编辑', () => change(clearPerson)),
          ]),
        ]),
        input('find', '按姓名、分组或地址搜索', onChange: (_) => change()),
        title('共 ${roster.length} 人'),
        for (final p in roster.where(
          (p) => [
            p['name'],
            p['group'],
            p['address'],
          ].join(' ').toLowerCase().contains(search),
        ))
          panel([
            title("${p['name']}  ${p['group']}", size: 16),
            copyLine(p['address']),
            actions([
              ghost(
                '编辑',
                () => change(() {
                  editing = p['id'];
                  editVersion = p['version'];
                  field('person').text = p['name'];
                  field('group').text = p['group'];
                  field('addr').text = p['address'];
                  top();
                }),
              ),
              ghost(
                '删除',
                () => perform('删除名册资料', () async {
                  if (!await agree('删除成员', '从名册删除 ${p['name']}，不改变链上资格。'))
                    return;
                  await account!.request(
                    rosterPath(p['id'], p['version']),
                    method: 'DELETE',
                  );
                  clearPerson();
                  await loadRoster();
                }),
              ),
            ]),
          ]),
      ],
    ]);
  }

  Future<void> setOrg(bool? grant) async {
    final a = addr(val('target'));
    if (grant != null) {
      await transact(
        'setOrganizer',
        [a, grant],
        'OrganizerChanged',
        '${grant ? '授予' : '撤销'}组织方权限\n${a.eip55With0x}',
      );
    }
    status =
        '${short(a.with0x)}  ${await chain.one('organizers', [a]) ? '已获授权' : '当前未获授权'}';
  }

  Widget adminView() => stack([
    heading('管理员中心', '核对地址后授权。撤销权限不改变已发布活动。'),
    panel([
      primary('预报名审核', () => go('自助报名')),
      input('target', '组织方钱包地址'),
      actions([
        for (final g in [null, true, false])
          ghost(
            g == null
                ? '查询'
                : g
                ? '授权'
                : '撤销',
            () => perform('核对组织方权限', () => setOrg(g)),
          ),
      ]),
      if (status.isNotEmpty) txt(status),
    ]),
    panel([
      title('链上授权历史'),
      ghost(
        '读取授权记录',
        () => perform('扫描授权事件', () async {
          roleEvents = (await chain.events(
            'OrganizerChanged',
            await chain.height(),
            progress: meter,
          )).reversed.toList();
        }),
      ),
      for (final e in roleEvents) ...[
        txt('${e['args'][1] ? '授予' : '撤销'} · 区块 #${e['blockNumber']}'),
        copyLine(e['args'][0]),
        ghost('查看交易', () => link('$explorer/tx/${e['transactionHash']}')),
      ],
    ]),
    panel([
      title('系统维护'),
      txt('备用部署仅生成一份新的测试合约，不更换当前合约或用户数据。'),
      ghost(
        '部署备用测试合约',
        () => perform('部署备用合约', () async {
          if (toAddr(await chain.one('admin', [])) != me) fail('仅管理员可以部署');
          final r = await transact(
            'deploy',
            [],
            'deploy',
            '部署备用 CampusVoting，当前地址将成为新合约管理员。',
          );
          await saveJson('deployment-conflux', {
            'chainId': 71,
            'address': r['contractAddress'],
            'admin': me,
            'transactionHash': r['transactionHash'],
            'deploymentBlock': number(r['blockNumber']),
          });
        }),
      ),
    ]),
  ]);
}

extension SiteCheck on Uri {
  String? get originOrNull =>
      scheme == 'https' && hasAuthority && userInfo.isEmpty ? origin : null;
}

class Scanner extends StatefulWidget {
  const Scanner({super.key});
  @override
  State<Scanner> createState() => _ScannerState();
}

class _ScannerState extends State<Scanner> {
  bool found = false;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('扫描 ChainVote 报名码')),
    body: MobileScanner(
      onDetect: (capture) {
        final value = capture.barcodes.firstOrNull?.rawValue;
        if (!found && value != null) {
          found = true;
          Navigator.pop(context, value);
        }
      },
    ),
  );
}
