import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../components/service_logo.dart';

const _opLabels = {
  'playlist': 'Playlists',
  'search': 'Search',
  'channelVideos': 'Channel videos',
  'channelPlaylists': 'Channel playlists',
  'video': 'Streams (playback)',
};

class _Instance {
  _Instance({required this.id, required this.kind, required this.url});
  final String id;
  String kind;
  String url;
}

/// Shared source picker used by onboarding and Settings → Sources. Add sources
/// (a service + its instance URL — no built-in, URL required), test them, then
/// order them per feature (primary → fallbacks). Persists to /api/providers.
class ProviderConfigEditor extends ConsumerStatefulWidget {
  const ProviderConfigEditor({super.key, this.onSaved, this.saveLabel = 'Save'});

  final VoidCallback? onSaved;
  final String saveLabel;

  @override
  ConsumerState<ProviderConfigEditor> createState() => ProviderConfigEditorState();
}

class ProviderConfigEditorState extends ConsumerState<ProviderConfigEditor> {
  bool _loading = true;
  bool _saving = false;
  bool _advanced = false;

  List<String> _operations = [];
  List<String> _kinds = [];
  Map<String, List<String>> _recommended = {}; // op -> [kind]
  final List<_Instance> _instances = [];
  final Map<String, List<String>> _routing = {}; // op -> [instanceId]

  // Add-source form state.
  String _addKind = 'ytdlp';
  final _addUrl = TextEditingController();
  bool _addTesting = false;
  String? _addTestResult;

  int _seq = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _addUrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final data = await ref.read(repositoryProvider).providersConfig();
      _operations = (data['operations'] as List?)?.cast<String>() ?? _opLabels.keys.toList();
      _kinds = (data['providerKinds'] as List?)?.cast<String>() ?? ['piped', 'ytdlp', 'invidious'];
      final rec = (data['recommendedKindOrder'] as Map?)?.cast<String, dynamic>() ?? {};
      _recommended = {for (final e in rec.entries) e.key: (e.value as List).cast<String>()};
      final cfg = (data['config'] as Map?)?.cast<String, dynamic>() ?? {};
      for (final i in (cfg['instances'] as List?) ?? const []) {
        final m = (i as Map).cast<String, dynamic>();
        _instances.add(_Instance(id: '${m['id']}', kind: '${m['kind']}', url: '${m['url']}'));
      }
      final routing = (cfg['routing'] as Map?)?.cast<String, dynamic>() ?? {};
      for (final op in _operations) {
        _routing[op] = ((routing[op] as List?) ?? const []).cast<String>().toList();
      }
      if (_kinds.isNotEmpty) _addKind = _recommended['playlist']?.first ?? _kinds.first;
      setState(() => _loading = false);
    } catch (_) {
      setState(() => _loading = false);
    }
  }

  String _newId() => 'inst-${DateTime.now().microsecondsSinceEpoch}-${_seq++}';

  void _addSource() {
    final url = _addUrl.text.trim();
    if (url.isEmpty) {
      setState(() => _addTestResult = 'Enter a URL first');
      return;
    }
    final inst = _Instance(id: _newId(), kind: _addKind, url: url);
    setState(() {
      _instances.add(inst);
      // Append to every feature whose recommended kinds include this service —
      // first source added becomes primary everywhere.
      for (final op in _operations) {
        final prefers = _recommended[op] ?? const [];
        if (_instances.length == 1 || prefers.contains(inst.kind)) {
          (_routing[op] ??= []).add(inst.id);
        }
      }
      _addUrl.clear();
      _addTestResult = null;
    });
  }

  void _removeInstance(_Instance inst) {
    setState(() {
      _instances.removeWhere((i) => i.id == inst.id);
      for (final list in _routing.values) {
        list.remove(inst.id);
      }
    });
  }

  Future<void> _test(String kind, String url, void Function(String) setResult) async {
    if (url.trim().isEmpty) {
      setResult('Enter a URL to test');
      return;
    }
    try {
      final r = await ref.read(repositoryProvider).testProvider(kind, url.trim());
      final ok = r['ok'] == true;
      setResult(ok
          ? '✓ ${r['latencyMs']}ms${r['version'] != null ? ' · ${r['version']}' : ''}'
          : '✗ ${r['error'] ?? 'unreachable'}');
    } catch (e) {
      setResult('✗ $e');
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final body = {
      'instances': [
        for (final i in _instances) {'id': i.id, 'kind': i.kind, 'url': i.url},
      ],
      'routing': {
        for (final op in _operations) op: (_routing[op] ?? const []),
      },
    };
    bool ok = false;
    try {
      ok = await ref.read(repositoryProvider).saveProvidersConfig(body);
    } catch (_) {}
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) {
      widget.onSaved?.call();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Save failed — try again')));
    }
  }

  _Instance? _byId(String id) => _instances.where((i) => i.id == id).firstOrNull;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_loading) return const Center(child: CircularProgressIndicator());
    // The picker is primarily set up on web/desktop — constrain to a readable
    // column so the form doesn't stretch across a wide window.
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        Text('Add a source', style: theme.textTheme.titleMedium),
        const SizedBox(height: 4),
        Text('Pick a service and enter its instance URL. There’s no built-in instance — you bring your own.',
            style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
        const SizedBox(height: 12),
        _kindBoxes(theme),
        const SizedBox(height: 12),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: TextField(
                controller: _addUrl,
                keyboardType: TextInputType.url,
                autocorrect: false,
                decoration: InputDecoration(
                  isDense: true,
                  border: const OutlineInputBorder(),
                  labelText: '${ServiceLogo.labels[_addKind]} instance URL',
                  hintText: 'https://...',
                ),
              ),
            ),
            const SizedBox(width: 8),
            _addTesting
                ? const Padding(
                    padding: EdgeInsets.all(8),
                    child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)))
                : OutlinedButton(
                    onPressed: () async {
                      setState(() => _addTesting = true);
                      await _test(_addKind, _addUrl.text, (r) => _addTestResult = r);
                      if (mounted) setState(() => _addTesting = false);
                    },
                    child: const Text('Test'),
                  ),
          ],
        ),
        if (_addTestResult != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(_addTestResult!,
                style: TextStyle(
                    fontSize: 12,
                    color: _addTestResult!.startsWith('✓') ? Colors.green : theme.colorScheme.error)),
          ),
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.tonalIcon(
            onPressed: _addSource,
            icon: const Icon(Icons.add, size: 18),
            label: const Text('Add source'),
          ),
        ),
        if (_instances.isNotEmpty) ...[
          const SizedBox(height: 20),
          Text('Your sources', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (final inst in _instances) _sourceRow(inst, theme),
        ],
        const SizedBox(height: 8),
        InkWell(
          onTap: () => setState(() => _advanced = !_advanced),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Row(
              children: [
                Icon(Icons.tune, size: 18, color: theme.colorScheme.primary),
                const SizedBox(width: 8),
                Text('Advanced — order sources per feature',
                    style: TextStyle(fontWeight: FontWeight.w600, color: theme.colorScheme.primary)),
                const Spacer(),
                Icon(_advanced ? Icons.expand_less : Icons.expand_more, color: theme.colorScheme.primary),
              ],
            ),
          ),
        ),
        if (_advanced) _advancedSection(theme),
        const SizedBox(height: 20),
        _saving
            ? const Center(child: CircularProgressIndicator())
            : FilledButton(
                onPressed: _instances.isEmpty ? null : _save,
                child: SizedBox(width: double.infinity, child: Center(child: Text(widget.saveLabel))),
              ),
        ],
        ),
      ),
    );
  }

  Widget _kindBoxes(ThemeData theme) {
    return Row(
      children: [
        for (int i = 0; i < _kinds.length; i++) ...[
          Expanded(child: _kindBox(_kinds[i], i == 0, theme)),
          if (i < _kinds.length - 1) const SizedBox(width: 8),
        ],
      ],
    );
  }

  Widget _kindBox(String kind, bool recommended, ThemeData theme) {
    final selected = _addKind == kind;
    return GestureDetector(
      onTap: () => setState(() => _addKind = kind),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
        decoration: BoxDecoration(
          color: theme.colorScheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? theme.colorScheme.primary : theme.dividerColor,
            width: selected ? 2 : 1,
          ),
        ),
        child: Column(
          children: [
            if (recommended)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text('Recommended',
                    style: TextStyle(fontSize: 10, color: theme.colorScheme.primary)),
              ),
            ServiceLogo(kind: kind, size: 30),
            const SizedBox(height: 6),
            Text(ServiceLogo.labels[kind] ?? kind, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500)),
          ],
        ),
      ),
    );
  }

  Widget _sourceRow(_Instance inst, ThemeData theme) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: ServiceLogo(kind: inst.kind, size: 26),
        title: Text(ServiceLogo.labels[inst.kind] ?? inst.kind),
        subtitle: Text(inst.url, maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: IconButton(
          icon: const Icon(Icons.delete_outline),
          tooltip: 'Remove',
          onPressed: () => _removeInstance(inst),
        ),
      ),
    );
  }

  Widget _advancedSection(ThemeData theme) {
    return Container(
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(12),
      ),
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('First is primary, the rest are fallbacks. Drag to reorder; add any of your sources.',
              style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
          const SizedBox(height: 12),
          for (final op in _operations) _opChain(op, theme),
        ],
      ),
    );
  }

  Widget _opChain(String op, ThemeData theme) {
    final ids = _routing[op] ?? [];
    final available = _instances.where((i) => !ids.contains(i.id)).toList();
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(_opLabels[op] ?? op, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
          const SizedBox(height: 4),
          if (ids.isEmpty)
            Text('No source — add one below.',
                style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
          ReorderableListView(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            buildDefaultDragHandles: false,
            onReorder: (oldI, newI) => setState(() {
              if (newI > oldI) newI -= 1;
              final id = ids.removeAt(oldI);
              ids.insert(newI, id);
            }),
            children: [
              for (int i = 0; i < ids.length; i++)
                _chainRow(op, ids, i, theme),
            ],
          ),
          if (available.isNotEmpty)
            PopupMenuButton<String>(
              onSelected: (id) => setState(() => (_routing[op] ??= []).add(id)),
              itemBuilder: (_) => [
                for (final inst in available)
                  PopupMenuItem(
                    value: inst.id,
                    child: Row(children: [
                      ServiceLogo(kind: inst.kind, size: 18),
                      const SizedBox(width: 8),
                      Flexible(child: Text(inst.url, overflow: TextOverflow.ellipsis)),
                    ]),
                  ),
              ],
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.add, size: 16, color: theme.colorScheme.primary),
                  const SizedBox(width: 4),
                  Text('add source', style: TextStyle(fontSize: 12, color: theme.colorScheme.primary)),
                ]),
              ),
            ),
        ],
      ),
    );
  }

  Widget _chainRow(String op, List<String> ids, int i, ThemeData theme) {
    final inst = _byId(ids[i]);
    final label = i == 0 ? 'primary' : 'fallback $i';
    return Container(
      key: ValueKey('$op-${ids[i]}'),
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: theme.dividerColor, width: 0.5),
      ),
      child: Row(
        children: [
          ReorderableDragStartListener(index: i, child: const Icon(Icons.drag_handle, size: 18)),
          const SizedBox(width: 6),
          if (inst != null) ServiceLogo(kind: inst.kind, size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text(inst?.url ?? ids[i], maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
          ),
          Text(label,
              style: TextStyle(
                  fontSize: 10, color: i == 0 ? theme.colorScheme.primary : theme.hintColor)),
          IconButton(
            visualDensity: VisualDensity.compact,
            icon: const Icon(Icons.close, size: 16),
            onPressed: () => setState(() => ids.removeAt(i)),
          ),
        ],
      ),
    );
  }
}
