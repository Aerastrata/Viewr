import 'package:flutter/widgets.dart';
import 'package:scroll_animator/scroll_animator.dart';

/// An [AnimatedScrollController] that scales mouse-wheel deltas by [speed] so web
/// wheel scrolling covers the same distance per notch as native browser
/// scrolling — Flutter web under-shoots the native amount. `speed: 1.0` is the
/// package default; higher scrolls further per notch.
class SpeedAnimatedScrollController extends AnimatedScrollController {
  SpeedAnimatedScrollController({
    required ScrollAnimationFactory animationFactory,
    this.speed = 1.0,
  })  : _factory = animationFactory,
        super(animationFactory: animationFactory);

  final ScrollAnimationFactory _factory;
  final double speed;

  @override
  ScrollPosition createScrollPosition(
    ScrollPhysics physics,
    ScrollContext context,
    ScrollPosition? oldPosition,
  ) =>
      _SpeedAnimatedScrollPosition(
        animationFactory: _factory,
        physics: physics,
        context: context,
        initialPixels: initialScrollOffset,
        keepScrollOffset: keepScrollOffset,
        oldPosition: oldPosition,
        debugLabel: debugLabel,
        speed: speed,
      );
}

class _SpeedAnimatedScrollPosition extends AnimatedScrollPosition {
  _SpeedAnimatedScrollPosition({
    required super.animationFactory,
    required super.physics,
    required super.context,
    super.initialPixels,
    super.keepScrollOffset,
    super.oldPosition,
    super.debugLabel,
    required this.speed,
  });

  final double speed;

  // delta == 0.0 is the inertia-cancel signal; keep it exact so it still cancels.
  @override
  void pointerScroll(double delta) =>
      super.pointerScroll(delta == 0.0 ? 0.0 : delta * speed);
}
