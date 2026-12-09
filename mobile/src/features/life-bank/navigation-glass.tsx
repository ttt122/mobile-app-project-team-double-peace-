import { MaskedView } from '@expo/ui/community/masked-view';
import { BlurView } from 'expo-blur';
import type { ComponentProps, ComponentRef, RefObject } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, {
  Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop,
} from 'react-native-svg';

import { palette } from '@/life-bank/theme';
import { colors } from '@/theme/tokens';

export const dockHeight = 66;
export const sphereSize = 60;
export const sphereRise = 18;
const notchRadius = sphereSize / 2 + 5;
const notchShoulder = 44;
export const edgeTabInset = 57;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedGroup = Animated.createAnimatedComponent(G);
const web = Platform.OS === 'web';
type TabGlyph = { name: string; path: string };

// The middle curves track a circle concentric with the sphere. The short shoulders
// meet it tangentially and ease back into the horizontal edge of the dock.
export function dockPath(width: number, center: number, depth: number) {
  'worklet';
  const cx = Math.round(center * 100) / 100;
  const cy = sphereSize / 2 - sphereRise;
  const tilt = Math.PI / 9;
  const spread = 0.5 + depth * 0.5;
  const x = notchRadius * Math.cos(tilt) * spread;
  const y = cy + notchRadius * Math.sin(tilt);
  const dx = Math.sin(tilt) * spread;
  const dy = Math.cos(tilt);
  const handle = (4 / 3) * notchRadius * Math.tan((Math.PI / 2 - tilt) / 4);
  const radius = dockHeight / 2;
  const shoulder = notchShoulder * spread;
  const leftShoulder = cx - shoulder;
  const rightShoulder = cx + shoulder;
  // Compress the top half of the end caps near the outer tabs, without a corner
  // at the point where the cap and the horizontal shoulder meet.
  const leftCap = Math.min(radius, leftShoulder);
  const rightCap = Math.min(radius, width - rightShoulder);

  return [
    `M ${leftCap} 0 H ${leftShoulder}`,
    `C ${leftShoulder + 7 * spread} 0 ${cx - x - dx * 13} ${(y - dy * 13) * depth} ${cx - x} ${y * depth}`,
    `C ${cx - x + dx * handle} ${(y + dy * handle) * depth} ${cx - handle * spread} ${(cy + notchRadius) * depth} ${cx} ${(cy + notchRadius) * depth}`,
    `C ${cx + handle * spread} ${(cy + notchRadius) * depth} ${cx + x - dx * handle} ${(y + dy * handle) * depth} ${cx + x} ${y * depth}`,
    `C ${cx + x + dx * 13} ${(y - dy * 13) * depth} ${rightShoulder - 7 * spread} 0 ${rightShoulder} 0`,
    `H ${width - rightCap} A ${rightCap} ${radius} 0 0 1 ${width} ${radius}`,
    `A ${radius} ${radius} 0 0 1 ${width - radius} ${dockHeight} H ${radius}`,
    `A ${radius} ${radius} 0 0 1 0 ${radius} A ${leftCap} ${radius} 0 0 1 ${leftCap} 0 Z`,
  ].join(' ');
}

function DockContour({ path, ...props }: ComponentProps<typeof Path> & { path: SharedValue<string> }) {
  const animatedProps = useAnimatedProps(() => ({ d: path.get() }));
  return <AnimatedPath {...props} animatedProps={animatedProps} />;
}

export function DockGlass({ width, dark, path, center, presence, iconPosition, iconBounce, tabs, tabSpacing, blurTarget }: {
  width: number; dark: boolean; path: SharedValue<string>;
  center: SharedValue<number>; presence: SharedValue<number>;
  iconPosition: SharedValue<number>; iconBounce: SharedValue<number>;
  tabs: readonly TabGlyph[]; tabSpacing: number;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
}) {
  const webClip = useAnimatedStyle(() => ({ clipPath: `path('${path.get()}')` }) as ViewStyle);
  const android = Platform.OS === 'android';
  const supportsBlur = !android || Number(Platform.Version) >= 31;
  const blur = (
    <BlurView
      style={StyleSheet.absoluteFill}
      blurTarget={blurTarget}
      blurMethod={android ? 'dimezisBlurViewSdk31Plus' : undefined}
      intensity={dark ? 24 : 30}
      tint={dark ? 'dark' : 'light'}
    />
  );
  const baseColor = dark ? colors.dark.surface : palette.surface;
  const baseOpacity = supportsBlur ? (dark ? 0.12 : 0.28) : 0.90;

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      <Svg style={styles.shadow} width={width + 16} height={dockHeight + 20} viewBox={`-8 -8 ${width + 16} ${dockHeight + 20}`}>
        <DockContour path={path} y={4} stroke={palette.solid} strokeWidth={8} fill={palette.solid} opacity={dark ? 0.075 : 0.022} />
        <DockContour path={path} y={3} stroke={palette.solid} strokeWidth={4} fill={palette.solid} opacity={dark ? 0.085 : 0.04} />
      </Svg>
      {web ? (
        <Animated.View style={[StyleSheet.absoluteFill, webClip]}>{blur}</Animated.View>
      ) : (
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={<Svg width={width} height={dockHeight} viewBox={`0 0 ${width} ${dockHeight}`}><DockContour path={path} fill="black" /></Svg>}
        >
          {blur}
        </MaskedView>
      )}
      <Svg style={styles.surface} width={width} height={dockHeight + sphereRise}
        viewBox={`0 ${-sphereRise} ${width} ${dockHeight + sphereRise}`}>
        <Defs>
          <LinearGradient id="dock-reflection" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={palette.surface} stopOpacity={dark ? 0.075 : 0.24} />
            <Stop offset="0.56" stopColor={palette.surface} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="dock-edge" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={palette.surface} stopOpacity={dark ? 0.26 : 0.96} />
            <Stop offset="1" stopColor={dark ? colors.dark.gold : palette.goldInk} stopOpacity={dark ? 0.23 : 0.19} />
          </LinearGradient>
        </Defs>
        <DockContour path={path} fill={baseColor} fillOpacity={baseOpacity} />
        <DockContour path={path} fill="url(#dock-reflection)" stroke="url(#dock-edge)" strokeWidth={1.35} />
        {tabs.map((tab, index) => (
          <DockGlyph key={tab.name} path={tab.path} index={index} tabCenter={edgeTabInset + index * tabSpacing}
            color={dark ? colors.dark.text : palette.muted} center={center} presence={presence} iconPosition={iconPosition} />
        ))}
        <SphereGlass dark={dark} tabs={tabs} iconPosition={iconPosition} iconBounce={iconBounce}
          center={center} presence={presence} />
      </Svg>
    </View>
  );
}

function sphereGlyphOpacity(position: number, index: number) {
  'worklet';
  // Crossfade the two glyphs briefly as the sphere passes their midpoint.
  const distance = Math.abs(position - index);
  return Math.max(0, Math.min(1, (0.62 - distance) / 0.24));
}

function DockGlyph({ path, index, color, tabCenter, center, presence, iconPosition }: {
  path: string; index: number; color: string; tabCenter: number;
  center: SharedValue<number>; presence: SharedValue<number>; iconPosition: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => {
    const distance = Math.abs(tabCenter - center.get());
    const sphereOpacity = sphereGlyphOpacity(iconPosition.get(), index);
    return { opacity: 1 - presence.get() * Math.max(sphereOpacity, 1 - distance / 32) };
  });

  return <AnimatedPath d={path} x={tabCenter - 12} y={dockHeight / 2 - 12} fill="none"
    stroke={color} strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" animatedProps={animatedProps} />;
}

function SphereGlyph({ path, index, iconPosition }: {
  path: string; index: number; iconPosition: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => ({ opacity: sphereGlyphOpacity(iconPosition.get(), index) }));

  return <AnimatedPath d={path} transform="translate(16 16) scale(1.167)" fill="none"
    stroke={palette.goldInk} strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round"
    animatedProps={animatedProps} />;
}

type GroupProps = ComponentProps<typeof G> & { matrix?: number[] };

function SphereGlass({ dark, tabs, iconPosition, iconBounce, center, presence }: {
  dark: boolean; tabs: readonly TabGlyph[]; iconPosition: SharedValue<number>; iconBounce: SharedValue<number>;
  center: SharedValue<number>; presence: SharedValue<number>;
}) {
  const light = colors.light;
  // Draw the sphere and contour in one SVG so their positions repaint together.
  const animatedProps = useAnimatedProps<GroupProps>(() => {
    const x = center.get() - sphereSize / 2;
    const opacity = presence.get();
    return web ? { opacity, transform: `translate(${x} ${-sphereRise})` }
      : { opacity, matrix: [1, 0, 0, 1, x, -sphereRise] };
  });
  const glyphProps = useAnimatedProps<GroupProps>(() => {
    const bounce = iconBounce.get();
    const scale = 1 + bounce * 0.1;
    const x = (sphereSize / 2) * (1 - scale);
    const y = x - bounce * 3;
    return web ? { transform: `translate(${x} ${y}) scale(${scale})` }
      : { matrix: [scale, 0, 0, scale, x, y] };
  });

  return (
    <AnimatedGroup animatedProps={animatedProps}>
      <Defs>
        <RadialGradient id="sphere-shadow">
          <Stop offset="0" stopColor={palette.solid} stopOpacity={dark ? 0.40 : 0.24} />
          <Stop offset="0.65" stopColor={palette.solid} stopOpacity={dark ? 0.21 : 0.14} />
          <Stop offset="1" stopColor={palette.solid} stopOpacity="0" />
        </RadialGradient>
        <ClipPath id="sphere-rim"><Circle cx="30" cy="30" r="29.5" /></ClipPath>
        <RadialGradient id="sphere-depth" cx="33%" cy="24%" rx="73%" ry="76%">
          <Stop offset="0" stopColor={light.surface} stopOpacity={0.22} />
          <Stop offset="0.32" stopColor={light['gold-soft']} stopOpacity={0.27} />
          <Stop offset="0.64" stopColor={light['olive-1']} stopOpacity={0.36} />
          <Stop offset="0.86" stopColor={light['olive-2']} stopOpacity={0.50} />
          <Stop offset="1" stopColor={dark ? colors.dark['olive-3'] : light['olive-3']} stopOpacity={0.65} />
        </RadialGradient>
        <RadialGradient id="sphere-glint" cx="35%" cy="30%" rx="63%" ry="69%">
          <Stop offset="0" stopColor={light.surface} stopOpacity="0.60" />
          <Stop offset="0.40" stopColor={light.surface} stopOpacity="0.18" />
          <Stop offset="1" stopColor={light.surface} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="sphere-bounce" cx="54%" cy="70%" rx="53%" ry="54%">
          <Stop offset="0" stopColor={light.surface} stopOpacity="0.30" />
          <Stop offset="1" stopColor={light.surface} stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id="sphere-edge" x1="16%" y1="0%" x2="80%" y2="100%">
          <Stop offset="0" stopColor={light.surface} stopOpacity="0.97" />
          <Stop offset="0.49" stopColor={light.surface} stopOpacity="0.23" />
          <Stop offset="0.82" stopColor={palette.goldInk} stopOpacity="0.40" />
          <Stop offset="1" stopColor={light['gold-soft']} stopOpacity="0.58" />
        </LinearGradient>
      </Defs>
      <Ellipse cx="30" cy="56" rx="32" ry="12" fill="url(#sphere-shadow)" />
      <G clipPath="url(#sphere-rim)">
        <Circle cx="30" cy="30" r="30" fill="url(#sphere-depth)" />
        <Ellipse cx="22" cy="16" rx="24" ry="13" transform="rotate(-33 22 16)" fill="url(#sphere-glint)" />
        <Ellipse cx="33" cy="51" rx="20" ry="8" transform="rotate(-12 33 51)" fill="url(#sphere-bounce)" />
      </G>
      <Circle cx="30" cy="30" r="29.3" fill="none" stroke="url(#sphere-edge)" strokeWidth="1" />
      <AnimatedGroup animatedProps={glyphProps}>
        {tabs.map((tab, index) => (
          <SphereGlyph key={tab.name} path={tab.path} index={index} iconPosition={iconPosition} />
        ))}
      </AnimatedGroup>
    </AnimatedGroup>
  );
}

const styles = StyleSheet.create({
  shadow: { position: 'absolute', left: -8, top: -8 },
  surface: { position: 'absolute', left: 0, top: -sphereRise },
});
