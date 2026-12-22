/// Route paths. Ported from the Kotlin `Routes` object (go_router uses real
/// URL-style paths rather than the Compose "name/{arg}" templates).
class Routes {
  static const login = '/login';
  static const onboarding = '/onboarding';
  static const home = '/home';
  static const clips = '/clips';
  static const explore = '/explore';
  static const subscriptions = '/creators';
  static const library = '/library';
  static const history = '/history';
  static const watchLater = '/watch-later';
  static const liked = '/liked';
  static const search = '/search';
  static const account = '/account';
  static const notifications = '/notifications';

  static String watch(String videoId) => '/watch/$videoId';
  static String shorts(String videoId) => '/shorts/$videoId';
  static String channel(String channelId) => '/channel/$channelId';
}
