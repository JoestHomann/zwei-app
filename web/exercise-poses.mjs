// How the exercises are drawn. Every movement is ZWEI's own drawing: a pose names the
// joints seen from the side, and web/figure.mjs solves elbows and knees.
// h hip, s shoulder, a and b hands (near, far), f and g ankles (near, far), k knee,
// d direction of the head, t direction of the near foot, u of the far foot.
// The floor is at y 161. "scene" is drawn behind the figure, "gear" in front of it. "hot" names what works: arm, leg, shin, hip, torso, chest.

const weight = ({ a }) =>
  `<circle class="fg-gear" cx="${a[0]}" cy="${a[1]}" r="9"/>`;
const bandTo = (x, y) => (q) =>
  `<path class="fg-band" d="M${q.a[0]} ${q.a[1]} ${x} ${y}"/>`;
const bar = () => `<path class="fg-rail" d="M84 0H156"/>`;
const wall = () => `<path class="fg-rail" d="M192 -16V160"/>`;

// Machines and free weights of the gym.
const plate = ({ a }) =>
  `<circle class="fg-gear" cx="${a[0]}" cy="${a[1]}" r="14"/><circle class="fg-hole" cx="${a[0]}" cy="${a[1]}" r="4"/>`;
const pad = (d) => `<path class="fg-pad" d="${d}"/>`;
const frame = (d) => `<path class="fg-frame" d="${d}"/>`;
const cable = (x, y, [toX, toY]) =>
  `<path class="fg-band" d="M${x} ${y} ${toX} ${toY}"/>`;
const tower = (x) => frame(`M${x} -20V160M${x - 22} 160H${x + 18}`);
const seat = (x, back = true) =>
  frame(`M${x} 126V160M${x - 24} 160H${x + 40}`) +
  pad(`M${x - 18} 125H${x + 22}`) +
  (back ? pad(`M${x - 18} 62V116`) : "");
const bench = (from, to, y) =>
  pad(`M${from} ${y}H${to}`) +
  frame(`M${from + 10} ${y}V160M${to - 10} ${y}V160`);

const standing = { h: [112, 70], s: [114, 18], f: [112, 155] };
const lying = { h: [130, 148], s: [78, 148], d: [-1, 0.02] };
const flat = [128, 154];
const plank = { h: [121, 134], s: [172, 126], a: [199, 155], f: [36, 148] };
const quad = { h: [100, 108], s: [150, 104], d: [0.95, 0.1] };
const knee = [57, 155];
const hinge = { h: [94, 76], s: [142, 95], f: [108, 155], d: [0.95, 0.2] };
const hang = [120, 3];
const toes = [3, 10];

const list = {
  march: {
    hot: ["leg"],
    loop: 700,
    poses: [
      { ...standing, a: [140, 52], b: [96, 66], f: [128, 120], g: [112, 155] },
      { ...standing, a: [118, 70], b: [118, 70] },
      { ...standing, a: [96, 66], b: [140, 52], g: [128, 120] },
      { ...standing, a: [118, 70], b: [118, 70] },
    ],
  },
  squat: {
    hot: ["leg", "hip"],
    poses: [
      { h: [108, 70], s: [110, 18], a: [158, 30], f: [108, 155] },
      {
        h: [82, 117],
        s: [111, 74],
        a: [161, 76],
        f: [108, 155],
        d: [0.35, -0.94],
      },
    ],
  },
  "pause-squat": {
    hot: ["leg", "hip"],
    pause: true,
    poses: "squat",
  },
  "skater-squat": {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [110, 70],
        s: [113, 18],
        a: [152, 48],
        f: [112, 155],
        g: [76, 122],
        u: [-9, 5],
      },
      {
        h: [84, 113],
        s: [112, 69],
        a: [162, 74],
        f: [112, 155],
        g: [46, 143],
        d: [0.4, -0.92],
        u: [-9, 6],
      },
    ],
  },
  "split-squat": {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [92, 84],
        s: [93, 32],
        a: [100, 70],
        f: [128, 155],
        g: [50, 147],
        d: [0.05, -1],
        u: [8, 8],
      },
      {
        h: [88, 112],
        s: [89, 60],
        a: [96, 98],
        f: [128, 155],
        g: [50, 147],
        d: [0.05, -1],
        u: [8, 8],
      },
    ],
  },
  "reverse-lunge": {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [114, 70],
        s: [115, 18],
        a: [121, 56],
        f: [116, 155],
        g: [112, 155],
        d: [0.05, -1],
      },
      {
        h: [98, 84],
        s: [100, 32],
        a: [106, 70],
        f: [116, 155],
        g: [70, 142],
        d: [0.05, -1],
        u: [10, 6],
      },
      {
        h: [77, 112],
        s: [80, 60],
        a: [86, 98],
        f: [116, 155],
        g: [36, 147],
        d: [0.05, -1],
        u: [8, 8],
      },
    ],
  },
  "lunge-knee": {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [77, 112],
        s: [80, 60],
        a: [86, 98],
        f: [116, 155],
        g: [36, 147],
        d: [0.05, -1],
        u: [8, 8],
      },
      {
        h: [104, 78],
        s: [106, 26],
        a: [112, 64],
        f: [116, 155],
        g: [92, 134],
        d: [0.05, -1],
        u: [9, 7],
      },
      {
        h: [114, 70],
        s: [115, 18],
        a: [121, 56],
        f: [116, 155],
        g: [146, 116],
        d: [0.05, -1],
      },
    ],
  },
  bridge: {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [122, 149],
        s: [70, 149],
        a: [123, 154],
        f: [164, 154],
        d: [-1, 0.05],
      },
      {
        h: [118, 128],
        s: [70, 148],
        a: [123, 154],
        f: [164, 154],
        d: [-1, 0.12],
      },
    ],
  },
  "march-bridge": {
    hot: ["hip"],
    loop: 1300,
    poses: [
      {
        h: [118, 128],
        s: [70, 148],
        a: [123, 154],
        f: [164, 154],
        d: [-1, 0.12],
      },
      {
        h: [118, 128],
        s: [70, 148],
        a: [123, 154],
        f: [160, 92],
        g: [164, 154],
        d: [-1, 0.12],
      },
      {
        h: [118, 128],
        s: [70, 148],
        a: [123, 154],
        f: [164, 154],
        d: [-1, 0.12],
      },
      {
        h: [118, 128],
        s: [70, 148],
        a: [123, 154],
        f: [164, 154],
        g: [160, 92],
        d: [-1, 0.12],
      },
    ],
  },
  "single-bridge": {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [122, 149],
        s: [70, 149],
        a: [123, 154],
        f: [164, 154],
        g: [200, 116],
        d: [-1, 0.05],
        u: [4, -10],
      },
      {
        h: [118, 128],
        s: [70, 148],
        a: [123, 154],
        f: [164, 154],
        g: [197, 96],
        d: [-1, 0.12],
        u: [4, -10],
      },
    ],
  },
  "hip-hinge": {
    hot: ["leg", "hip"],
    poses: [
      { ...standing, a: [118, 52] },
      { ...hinge, a: [110, 84] },
    ],
  },
  "single-hinge": {
    hot: ["leg", "hip"],
    poses: [
      {
        h: [110, 70],
        s: [112, 18],
        a: [118, 70],
        f: [110, 155],
        g: [104, 150],
        d: [0.05, -1],
      },
      {
        h: [102, 78],
        s: [151, 95],
        a: [150, 148],
        f: [110, 155],
        g: [18, 90],
        d: [0.95, 0.25],
        u: [2, 11],
      },
    ],
  },
  "wall-push-up": {
    hot: ["arm", "chest"],
    gear: wall,
    poses: [
      { h: [123, 74], s: [140, 26], a: [187, 40], f: [96, 155] },
      { h: [139, 82], s: [166, 38], a: [187, 40], f: [96, 155] },
    ],
  },
  "knee-push-up": {
    hot: ["arm", "chest"],
    foot: [-5, -9],
    poses: [
      {
        h: [112, 121],
        s: [158, 100],
        a: [160, 155],
        k: [73, 153],
        f: [36, 133],
      },
      {
        h: [114, 138],
        s: [166, 140],
        a: [160, 155],
        k: [73, 153],
        f: [36, 133],
      },
    ],
  },
  "push-up": {
    hot: ["arm", "chest"],
    foot: toes,
    poses: [
      { h: [120, 119], s: [169, 101], a: [171, 155], f: [38, 147] },
      { h: [124, 143], s: [176, 141], a: [171, 155], f: [38, 147] },
    ],
  },
  "pause-push-up": {
    hot: ["arm", "chest"],
    foot: toes,
    pause: true,
    poses: "push-up",
  },
  "down-dog": {
    hot: ["arm", "torso"],
    foot: [9, 5],
    poses: [
      {
        h: [108, 110],
        s: [159, 113],
        a: [194, 155],
        f: [72, 151],
        d: [0.9, 0.35],
      },
      {
        h: [118, 80],
        s: [155, 117],
        a: [194, 155],
        f: [78, 153],
        d: [0.55, 0.83],
      },
    ],
  },
  "pike-push-up": {
    hot: ["arm"],
    foot: [4, 8],
    poses: [
      {
        h: [128, 78],
        s: [161, 118],
        a: [186, 155],
        f: [96, 149],
        d: [0.45, 0.89],
      },
      {
        h: [136, 82],
        s: [167, 124],
        a: [186, 155],
        f: [96, 149],
        d: [0.45, 0.89],
      },
    ],
  },
  "cobra-lift": {
    hot: ["torso"],
    foot: [-11, 1],
    poses: [
      {
        h: [112, 149],
        s: [162, 149],
        a: [110, 153],
        f: [27, 152],
        d: [1, 0.05],
      },
      {
        h: [112, 149],
        s: [161, 134],
        a: [110, 134],
        f: [27, 152],
        d: [1, -0.25],
      },
    ],
  },
  superman: {
    hot: ["torso", "hip"],
    foot: [-11, 1],
    poses: [
      {
        h: [112, 149],
        s: [162, 148],
        a: [216, 153],
        f: [27, 152],
        d: [1, -0.05],
      },
      {
        h: [112, 149],
        s: [162, 138],
        a: [215, 123],
        f: [28, 135],
        d: [1, -0.3],
      },
    ],
  },
  "superman-pull": {
    hot: ["torso", "arm"],
    elbow: -1,
    foot: [-11, 1],
    poses: [
      {
        h: [112, 149],
        s: [162, 138],
        a: [215, 125],
        f: [28, 137],
        d: [1, -0.3],
      },
      {
        h: [112, 149],
        s: [162, 136],
        a: [170, 126],
        f: [28, 137],
        d: [1, -0.3],
      },
    ],
  },
  "table-top": {
    hot: ["hip", "torso"],
    poses: [
      {
        h: [124, 146],
        s: [84, 113],
        a: [72, 155],
        f: [172, 154],
        d: [-0.35, -0.94],
      },
      {
        h: [130, 108],
        s: [78, 104],
        a: [72, 155],
        f: [172, 154],
        d: [-0.9, -0.44],
      },
    ],
  },
  "reverse-plank": {
    hot: ["hip", "torso"],
    foot: [4, -10],
    poses: [
      {
        h: [112, 147],
        s: [74, 112],
        a: [62, 155],
        f: [196, 149],
        d: [-0.35, -0.94],
      },
      {
        h: [116, 116],
        s: [67, 102],
        a: [62, 155],
        f: [196, 149],
        d: [-0.9, -0.44],
      },
    ],
  },
  "heel-taps": {
    hot: ["torso"],
    loop: 1300,
    poses: [
      { ...lying, a: flat, f: [172, 106] },
      { ...lying, a: flat, f: [176, 152], g: [172, 106] },
      { ...lying, a: flat, f: [172, 106] },
      { ...lying, a: flat, f: [172, 106], g: [176, 152] },
    ],
  },
  "dead-bug": {
    hot: ["torso"],
    loop: 1600,
    foot: [2, -11],
    poses: [
      { ...lying, a: [80, 94], f: [172, 106] },
      { ...lying, a: [80, 94], b: [26, 140], f: [213, 143], g: [172, 106] },
      { ...lying, a: [80, 94], f: [172, 106] },
      { ...lying, a: [26, 140], b: [80, 94], f: [172, 106], g: [213, 143] },
    ],
  },
  "leg-lowering": {
    hot: ["torso"],
    poses: [
      { ...lying, a: flat, f: [138, 64], t: [-10, -4] },
      { ...lying, a: flat, f: [213, 134], t: [3, -10] },
    ],
  },
  "knee-plank": {
    hot: ["torso"],
    foot: [-5, -9],
    poses: [
      {
        h: [116, 150],
        s: [163, 134],
        a: [193, 155],
        k: [74, 153],
        f: [38, 134],
      },
      {
        h: [116, 141],
        s: [166, 126],
        a: [193, 155],
        k: [74, 153],
        f: [38, 134],
      },
    ],
  },
  plank: {
    hot: ["torso"],
    foot: toes,
    poses: [
      { ...plank, h: [118, 146], s: [168, 133], k: [79, 154] },
      { ...plank, k: [78, 142] },
    ],
  },
  "plank-leg-lift": {
    hot: ["torso", "hip"],
    foot: toes,
    loop: 1300,
    poses: [
      plank,
      { ...plank, f: [42, 114], g: [36, 148] },
      plank,
      { ...plank, g: [42, 114] },
    ],
  },
  climbers: {
    hot: ["torso"],
    foot: toes,
    loop: 1000,
    poses: [
      {
        h: [119, 113],
        s: [169, 100],
        a: [171, 155],
        f: [122, 145],
        g: [38, 147],
      },
      {
        h: [119, 113],
        s: [169, 100],
        a: [171, 155],
        f: [38, 147],
        g: [122, 145],
      },
    ],
  },
  "bird-dog": {
    hot: ["torso", "hip"],
    foot: [-10, 2],
    loop: 1600,
    poses: [
      { ...quad, a: [152, 155], f: knee },
      { ...quad, a: [203, 92], b: [152, 155], f: knee, g: [16, 101] },
      { ...quad, a: [152, 155], f: knee },
      { ...quad, a: [152, 155], b: [203, 92], f: [16, 101], g: knee },
    ],
  },
  "knee-side-plank": {
    hot: ["torso"],
    foot: [-9, 5],
    poses: [
      {
        h: [116, 150],
        s: [163, 134],
        a: [193, 155],
        b: [160, 82],
        k: [74, 153],
        f: [38, 146],
      },
      {
        h: [116, 140],
        s: [166, 126],
        a: [193, 155],
        b: [166, 72],
        k: [74, 153],
        f: [38, 146],
      },
    ],
  },
  "side-plank": {
    hot: ["torso"],
    foot: [-3, 10],
    poses: [
      {
        h: [112, 150],
        s: [162, 136],
        a: [191, 155],
        b: [158, 84],
        k: [70, 154],
        f: [28, 149],
      },
      {
        h: [113, 134],
        s: [164, 126],
        a: [191, 155],
        b: [164, 72],
        k: [70, 142],
        f: [28, 149],
      },
    ],
  },
  "calf-raise": {
    hot: ["shin"],
    poses: [
      { ...standing, a: [118, 70] },
      { h: [114, 61], s: [116, 9], a: [120, 61], f: [114, 146], t: [9, 12] },
    ],
  },
  "single-calf-raise": {
    hot: ["shin"],
    poses: [
      { ...standing, a: [118, 70], g: [78, 124], u: [-9, 5] },
      {
        h: [114, 61],
        s: [116, 9],
        a: [120, 61],
        f: [114, 146],
        g: [80, 115],
        t: [9, 12],
        u: [-9, 5],
      },
    ],
  },
  "goblet-squat": {
    hot: ["leg", "hip"],
    gear: weight,
    poses: [
      { h: [108, 70], s: [110, 18], a: [130, 38], f: [108, 155] },
      {
        h: [82, 117],
        s: [109, 73],
        a: [133, 88],
        f: [108, 155],
        d: [0.35, -0.94],
      },
    ],
  },
  "band-squat": {
    hot: ["leg", "hip"],
    gear: bandTo(112, 160),
    poses: [
      { h: [108, 70], s: [110, 18], a: [126, 18], f: [108, 155] },
      {
        h: [82, 117],
        s: [109, 73],
        a: [126, 76],
        f: [108, 155],
        d: [0.35, -0.94],
      },
    ],
  },
  row: {
    hot: ["arm", "torso"],
    gear: weight,
    poses: [
      { ...hinge, a: [142, 147] },
      { ...hinge, a: [118, 108] },
    ],
  },
  "band-row": {
    hot: ["arm", "torso"],
    foot: [2, -11],
    gear: bandTo(177, 142),
    poses: [
      {
        h: [90, 147],
        s: [90, 95],
        a: [142, 112],
        f: [174, 151],
        d: [0.05, -1],
      },
      {
        h: [90, 147],
        s: [87, 95],
        a: [104, 122],
        f: [174, 151],
        d: [0.02, -1],
      },
    ],
  },
  press: {
    hot: ["arm"],
    foot: [-10, 3],
    gear: weight,
    poses: [
      {
        h: [112, 110],
        s: [112, 58],
        a: [128, 48],
        f: [70, 154],
        d: [0.05, -1],
      },
      { h: [112, 110], s: [112, 58], a: [116, 4], f: [70, 154], d: [-0.1, -1] },
    ],
  },
  "band-press": {
    hot: ["arm"],
    foot: [-10, 3],
    gear: bandTo(118, 160),
    poses: "press",
  },
  deadlift: {
    hot: ["leg", "hip"],
    gear: weight,
    poses: [
      { ...standing, a: [124, 70] },
      { ...hinge, a: [134, 136] },
    ],
  },
  "band-deadlift": {
    hot: ["leg", "hip"],
    gear: bandTo(114, 160),
    poses: "deadlift",
  },
  "bar-hang": {
    hot: ["arm", "torso"],
    foot: [-9, 5],
    gear: bar,
    poses: [
      { h: [120, 108], s: [120, 56], a: hang, f: [80, 153], d: [0.1, -1] },
      { h: [120, 104], s: [119, 52], a: hang, f: [80, 149], d: [0.1, -1] },
    ],
  },
  "slow-pull-up": {
    hot: ["arm", "torso"],
    foot: [-9, 5],
    gear: bar,
    poses: [
      { h: [112, 70], s: [112, 18], a: hang, f: [72, 115], d: [0.05, -1] },
      { h: [120, 108], s: [120, 56], a: hang, f: [80, 153], d: [0.1, -1] },
    ],
  },
  "pull-up": {
    hot: ["arm", "torso"],
    foot: [-9, 5],
    gear: bar,
    poses: [
      { h: [120, 108], s: [120, 56], a: hang, f: [80, 153], d: [0.1, -1] },
      { h: [112, 70], s: [112, 18], a: hang, f: [72, 115], d: [0.05, -1] },
    ],
  },

  "leg-press": {
    hot: ["leg", "hip"],
    foot: [-3, -11],
    scene: (q) =>
      pad("M28 82 66 143H96") +
      frame(
        `M60 146V160M20 160H220M98 160 212 92M${q.f[0] + 7} ${q.f[1] + 12} ${q.f[0] - 2} ${q.f[1] - 26}`,
      ),
    poses: [
      {
        h: [74, 134],
        s: [42, 93],
        a: [84, 126],
        f: [146, 88],
        d: [-0.35, -0.94],
      },
      {
        h: [74, 134],
        s: [42, 93],
        a: [84, 126],
        f: [116, 96],
        d: [-0.35, -0.94],
      },
    ],
  },
  "barbell-squat": {
    hot: ["leg", "hip"],
    gear: ({ s }) => plate({ a: [s[0] - 5, s[1] + 3] }),
    poses: [
      { h: [108, 70], s: [110, 18], a: [124, 26], f: [108, 155] },
      {
        h: [82, 117],
        s: [111, 74],
        a: [126, 80],
        f: [108, 155],
        d: [0.35, -0.94],
      },
    ],
  },
  "leg-extension": {
    hot: ["leg"],
    scene: () => seat(94),
    gear: ({ f }) =>
      `<circle class="fg-gear" cx="${f[0] + 4}" cy="${f[1] - 9}" r="6"/>`,
    poses: [
      {
        h: [92, 112],
        s: [88, 60],
        a: [104, 110],
        f: [132, 154],
        d: [0.05, -1],
      },
      {
        h: [92, 112],
        s: [86, 60],
        a: [104, 110],
        f: [178, 106],
        d: [0, -1],
        t: [4, -11],
      },
    ],
  },
  "dumbbell-lunge": {
    hot: ["leg", "hip"],
    gear: weight,
    poses: [
      {
        h: [114, 70],
        s: [115, 18],
        a: [118, 71],
        f: [116, 155],
        g: [112, 155],
        d: [0.05, -1],
      },
      {
        h: [98, 84],
        s: [100, 32],
        a: [103, 85],
        f: [116, 155],
        g: [70, 142],
        d: [0.05, -1],
        u: [10, 6],
      },
      {
        h: [77, 112],
        s: [80, 60],
        a: [83, 113],
        f: [116, 155],
        g: [36, 147],
        d: [0.05, -1],
        u: [8, 8],
      },
    ],
  },
  "leg-curl": {
    hot: ["leg"],
    scene: () => seat(94),
    gear: ({ f }) =>
      `<circle class="fg-gear" cx="${f[0] - 4}" cy="${f[1] + 8}" r="6"/>`,
    poses: [
      {
        h: [92, 112],
        s: [86, 60],
        a: [104, 110],
        f: [177, 116],
        d: [0, -1],
        t: [4, -11],
      },
      {
        h: [92, 112],
        s: [88, 60],
        a: [104, 110],
        f: [124, 150],
        d: [0.05, -1],
        t: [11, -2],
      },
    ],
  },
  "barbell-deadlift": { hot: ["leg", "hip"], gear: plate, poses: "deadlift" },
  "cable-kickback": {
    hot: ["hip"],
    scene: (q) => tower(204) + frame("M166 44H204") + cable(204, 150, q.f),
    poses: [
      {
        h: [112, 71],
        s: [122, 20],
        a: [166, 44],
        f: [118, 153],
        g: [110, 155],
      },
      {
        h: [110, 71],
        s: [126, 21],
        a: [166, 44],
        f: [52, 130],
        g: [110, 155],
        t: [3, 11],
        u: [11, 3],
      },
    ],
  },
  "hip-thrust": {
    hot: ["hip", "leg"],
    elbow: -1,
    scene: () => bench(34, 76, 126),
    gear: ({ h }) => plate({ a: [h[0], h[1] - 14] }),
    poses: [
      {
        h: [112, 146],
        s: [72, 112],
        a: [108, 130],
        f: [160, 155],
        d: [-0.7, -0.7],
      },
      {
        h: [123, 104],
        s: [72, 112],
        a: [117, 90],
        f: [160, 155],
        d: [-1, -0.15],
      },
    ],
  },
  "chest-press": {
    hot: ["arm", "chest"],
    scene: (q) =>
      seat(94) + frame(`M52 160V20H150L${q.a[0]} ${q.a[1] - 9}V${q.a[1] + 9}`),
    poses: [
      { h: [94, 114], s: [90, 62], a: [106, 76], f: [138, 155], d: [0.05, -1] },
      { h: [94, 114], s: [90, 62], a: [142, 74], f: [138, 155], d: [0.05, -1] },
    ],
  },
  "bench-press": {
    hot: ["arm", "chest"],
    scene: () => bench(34, 130, 116),
    gear: plate,
    poses: [
      {
        h: [118, 105],
        s: [66, 105],
        a: [70, 52],
        f: [154, 155],
        d: [-1, -0.05],
      },
      {
        h: [118, 105],
        s: [66, 105],
        a: [76, 88],
        f: [154, 155],
        d: [-1, -0.05],
      },
    ],
  },
  "dumbbell-bench": {
    hot: ["arm", "chest"],
    scene: () => bench(34, 130, 116),
    gear: weight,
    poses: "bench-press",
  },
  "incline-press": {
    hot: ["arm", "chest"],
    scene: () => pad("M56 88 98 134H132") + frame("M104 136V160M76 160H132"),
    gear: weight,
    poses: [
      {
        h: [112, 122],
        s: [74, 87],
        a: [92, 36],
        f: [154, 155],
        d: [-0.7, -0.7],
      },
      {
        h: [112, 122],
        s: [74, 87],
        a: [96, 74],
        f: [154, 155],
        d: [-0.7, -0.7],
      },
    ],
  },
  "assisted-dip": {
    hot: ["arm", "chest"],
    foot: [-10, 3],
    scene: ({ h }) =>
      pad(`M66 ${h[1] + 50}H128`) +
      frame(`M128 ${h[1] + 50}H190M190 0V160M160 160H214M116 88H190`),
    poses: [
      { h: [112, 84], s: [112, 32], a: [120, 86], f: [70, 128], d: [0.05, -1] },
      { h: [106, 106], s: [110, 54], a: [120, 86], f: [64, 150], d: [0.1, -1] },
    ],
  },
  "lat-pulldown": {
    hot: ["arm", "torso"],
    scene: (q) =>
      seat(100, false) +
      frame(`M190 160V-6H114M106 ${q.a[1] - 1}H126`) +
      cable(114, -6, q.a) +
      pad("M126 102H146"),
    poses: [
      { h: [98, 114], s: [96, 62], a: [114, 11], f: [142, 155], d: [0.05, -1] },
      {
        h: [98, 114],
        s: [90, 63],
        a: [114, 58],
        f: [142, 155],
        d: [-0.05, -1],
      },
    ],
  },
  "assisted-pull-up": {
    hot: ["arm", "torso"],
    foot: [-10, 3],
    scene: ({ h }) =>
      frame(`M96 0H190V160M160 160H214M136 ${h[1] + 50}H190`) +
      pad(`M76 ${h[1] + 50}H136`),
    poses: [
      { h: [120, 108], s: [120, 56], a: hang, f: [78, 152], d: [0.1, -1] },
      { h: [112, 70], s: [112, 18], a: hang, f: [70, 114], d: [0.05, -1] },
    ],
  },
  "cable-row": {
    hot: ["arm", "torso"],
    foot: [1, -11],
    scene: (q) =>
      pad("M56 141H104") +
      frame("M80 143V160M40 160H222M170 112V160M210 160V40") +
      cable(210, 97, q.a),
    poses: [
      { h: [82, 132], s: [90, 81], a: [142, 94], f: [158, 134], d: [0.15, -1] },
      {
        h: [82, 132],
        s: [80, 80],
        a: [102, 103],
        f: [158, 134],
        d: [0.05, -1],
      },
    ],
  },
  "machine-row": {
    hot: ["arm", "torso"],
    scene: (q) =>
      seat(92, false) +
      pad("M110 60V90") +
      frame(
        `M112 76H176M176 40V160M150 160H200M${q.a[0]} ${q.a[1] - 8}V${q.a[1] + 8}`,
      ),
    poses: [
      { h: [90, 114], s: [94, 62], a: [146, 76], f: [134, 155], d: [0.08, -1] },
      { h: [90, 114], s: [92, 62], a: [108, 84], f: [134, 155], d: [0.05, -1] },
    ],
  },
  "one-arm-row": {
    hot: ["arm", "torso"],
    scene: () => bench(136, 214, 128),
    gear: weight,
    poses: [
      {
        h: [88, 82],
        s: [136, 102],
        a: [138, 148],
        b: [168, 122],
        f: [96, 155],
        g: [74, 155],
        d: [0.95, 0.15],
      },
      {
        h: [88, 82],
        s: [136, 101],
        a: [112, 106],
        b: [168, 122],
        f: [96, 155],
        g: [74, 155],
        d: [0.95, 0.15],
      },
    ],
  },
  "barbell-row": {
    hot: ["arm", "torso"],
    gear: plate,
    poses: [
      { ...hinge, a: [142, 144] },
      { ...hinge, a: [120, 106] },
    ],
  },
  "shoulder-press": {
    hot: ["arm"],
    scene: (q) =>
      seat(96) + frame(`M52 160V-10H${q.a[0] + 14}V${q.a[1]}H${q.a[0] - 6}`),
    poses: [
      { h: [96, 114], s: [94, 62], a: [112, 48], f: [140, 155], d: [0.05, -1] },
      { h: [96, 114], s: [94, 62], a: [106, 9], f: [140, 155], d: [0.02, -1] },
    ],
  },
  "dumbbell-press": {
    hot: ["arm"],
    scene: () => seat(96),
    gear: weight,
    poses: "shoulder-press",
  },
  "face-pull": {
    hot: ["arm", "torso"],
    elbow: -1,
    scene: (q) => tower(212) + cable(212, 14, q.a),
    poses: [
      { h: [104, 70], s: [104, 18], a: [156, 22], f: [108, 155], g: [92, 155] },
      { h: [102, 70], s: [100, 18], a: [120, 8], f: [108, 155], g: [92, 155] },
    ],
  },
  "straight-arm-pulldown": {
    hot: ["torso"],
    elbow: -1,
    scene: (q) => tower(212) + cable(212, -10, q.a),
    poses: [
      { h: [94, 74], s: [112, 25], a: [160, 2], f: [104, 155] },
      { h: [94, 74], s: [112, 25], a: [124, 76], f: [104, 155] },
    ],
  },
  "cable-curl": {
    hot: ["arm"],
    scene: (q) => tower(204) + cable(204, 150, q.a),
    poses: [
      { ...standing, a: [126, 70] },
      { ...standing, a: [136, 32] },
    ],
  },
  "dumbbell-curl": { hot: ["arm"], gear: weight, poses: "cable-curl" },
  pushdown: {
    hot: ["arm"],
    scene: (q) => tower(204) + frame("M150 -18H204") + cable(150, -18, q.a),
    poses: [
      { h: [110, 70], s: [116, 18], a: [144, 36], f: [112, 155] },
      { h: [110, 70], s: [116, 18], a: [130, 70], f: [112, 155] },
    ],
  },
  "overhead-extension": {
    hot: ["arm"],
    scene: () => seat(108, false),
    gear: weight,
    poses: [
      { h: [108, 114], s: [108, 62], a: [112, 8], f: [150, 155] },
      { h: [108, 114], s: [108, 62], a: [82, 42], f: [150, 155] },
    ],
  },
  "cable-crunch": {
    hot: ["torso"],
    foot: [-10, 3],
    scene: (q) => tower(204) + frame("M156 -18H204") + cable(156, -18, q.a),
    poses: [
      { h: [100, 112], s: [112, 61], a: [130, 46], f: [58, 154] },
      {
        h: [98, 112],
        s: [139, 143],
        a: [152, 128],
        f: [58, 154],
        d: [0.75, 0.5],
      },
    ],
  },
  "back-extension": {
    hot: ["torso", "hip"],
    scene: () =>
      pad("M100 112 126 92") + frame("M112 104V160M60 160H150M40 160 60 146"),
    poses: [
      {
        h: [112, 84],
        s: [146, 45],
        a: [142, 64],
        f: [56, 149],
        d: [0.66, -0.75],
      },
      {
        h: [112, 84],
        s: [142, 126],
        a: [128, 114],
        f: [56, 149],
        d: [0.5, 0.86],
      },
    ],
  },
  "calf-machine": {
    hot: ["shin"],
    scene: ({ s }) =>
      frame(`M170 -10V160M140 160H200M${s[0] + 12} ${s[1] - 7}H170`),
    gear: ({ s }) => pad(`M${s[0] - 10} ${s[1] - 7}H${s[0] + 12}`),
    poses: [
      { ...standing, a: [134, 24] },
      { h: [114, 61], s: [116, 9], a: [136, 15], f: [114, 146], t: [9, 12] },
    ],
  },
  "seated-calf": {
    hot: ["shin"],
    scene: () => seat(88, false),
    gear: ({ f }) =>
      pad(`M${f[0] - 14} ${f[1] - 53}H${f[0] + 8}`) +
      frame(`M${f[0] + 8} ${f[1] - 53}H186M186 80V160`),
    poses: [
      { h: [88, 113], s: [88, 61], a: [122, 94], f: [130, 155] },
      { h: [88, 113], s: [88, 61], a: [122, 88], f: [132, 147], t: [9, 12] },
    ],
  },
};
export const drawings = Object.fromEntries(
  Object.entries(list).map(([id, x]) => [
    id,
    {
      ...x,
      poses: typeof x.poses === "string" ? list[x.poses].poses : x.poses,
    },
  ]),
);
