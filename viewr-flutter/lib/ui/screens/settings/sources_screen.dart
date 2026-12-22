import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'provider_config_editor.dart';

/// Settings → Sources. The same source picker as onboarding: add services with
/// their instance URLs and order them per feature.
class SourcesScreen extends ConsumerWidget {
  const SourcesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Sources')),
      body: ProviderConfigEditor(
        saveLabel: 'Save',
        onSaved: () => ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Sources saved')),
        ),
      ),
    );
  }
}
