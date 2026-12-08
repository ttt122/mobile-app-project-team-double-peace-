import { useEffect, type ComponentPropsWithRef } from 'react';
import { Platform, TextInput, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, {
  Easing, FadeInDown, interpolateColor, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';

import { useLifeBank } from './session';
import { motion, palette } from './theme';

const web = Platform.OS === 'web';
const easeOut = Easing.out(Easing.cubic);
const reveal = FadeInDown.duration(motion.control).easing(easeOut)
  .withInitialValues({ opacity: 0.55, transform: [{ translateY: 7 }] });
const AnimatedInput = Animated.createAnimatedComponent(TextInput);

export function Reveal(props: ViewProps) {
  const { reducedMotion } = useLifeBank();
  return <Animated.View {...props}
    entering={web || reducedMotion ? undefined : reveal}
    {...(web ? { dataSet: { lifeBankReveal: 'true' } } : {})} />;
}

export function MotionInput({ onFocus, onBlur, style, ...props }: ComponentPropsWithRef<typeof TextInput>) {
  const { reducedMotion } = useLifeBank();
  const focus = useSharedValue(0);
  const border = useAnimatedStyle(() => web ? {} : ({
    borderColor: interpolateColor(focus.get(), [0, 1], [palette.line, palette.goldInk]),
  }));

  return <AnimatedInput {...props}
    {...(web ? { dataSet: { lifeBankInput: 'true' } } : {})}
    style={[style, !web && border]}
    onFocus={event => {
      if (!web) focus.set(reducedMotion ? 1 : withTiming(1, { duration: motion.press }));
      onFocus?.(event);
    }}
    onBlur={event => {
      if (!web) focus.set(reducedMotion ? 0 : withTiming(0, { duration: motion.press }));
      onBlur?.(event);
    }} />;
}

export function ProgressFill({ percent, axis = 'width', style }: {
  percent: number; axis?: 'width' | 'height'; style?: StyleProp<ViewStyle>;
}) {
  const { reducedMotion } = useLifeBank();
  const target = Math.max(0, Math.min(100, percent));
  const progress = useSharedValue(reducedMotion ? target : 0);
  const size = useAnimatedStyle(() => ({ [axis]: `${progress.get()}%` }));

  useEffect(() => {
    progress.set(reducedMotion ? target : withTiming(target, { duration: motion.control, easing: easeOut }));
  }, [progress, reducedMotion, target]);

  return <Animated.View style={[style, size]} />;
}
