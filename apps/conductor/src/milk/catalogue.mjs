// The offline packer embeds this function verbatim. Keep it self-contained.
// Key spellings follow Mleko's legacy-preset.ts. Defaults describe the general
// Authentic path in legacy.ts, classic-wave.ts, legacy-geometry.ts and legacy-gpu.ts.
// null means absent or conditional. Bounds apply to new typed literals. They
// must never normalise imported bytes, EEL writes or intermediate draw values.
export function createMilkCatalogue() {
  const fields = [];
  function domain(name, unit, min = null, max = null, kind = 'number', nonZero = false) {
    return { type: 'Milk.' + name, unit, min, max, kind, nonZero };
  }
  const integer = (name, unit, min, max = null) => domain(name, unit, min, max, 'integer');
  const positive = (name, unit) => domain(name, unit, 0, null, 'number', true);
  const flag = domain('Flag', 'boolean', 0, 1, 'flag');
  const channel = domain('ColourChannel', 'intensity', 0, 1);
  const alpha = domain('Alpha', 'opacity', 0, 1);
  const radians = domain('Radians', 'rad');
  const position = domain('Coordinate', 'normalised position');
  const offset = domain('Offset', 'normalised displacement');
  const zoom = positive('Zoom', 'factor');
  const smoothing = domain('Smoothing', 'fraction', 0, 1);
  const rgb = ['r', 'g', 'b'];
  const axes = ['x', 'y'];

  // Contexts describe visibility of a seeded register. A write to the
  // register does not necessarily change the renderer's static setting.
  const preset = Object.freeze(['preset']);
  const frame = Object.freeze([...preset, 'init', 'frame']);
  const pixel = Object.freeze([...frame, 'pixel']);
  const waveFrame = Object.freeze([...preset, 'wave.init', 'wave.frame']);
  const wavePoint = Object.freeze([...waveFrame, 'wave.point']);
  const shapeFrame = Object.freeze([...preset, 'shape.init', 'shape.frame']);
  function family(group, slot = null, keyPrefix = '', pathPrefix = '') {
    return (key, path, valueType, defaultValue, note, contexts = preset, register = null) => {
      fields.push(
        Object.freeze({
          key: keyPrefix + key,
          path: pathPrefix + path,
          ...valueType,
          group,
          slot,
          defaultValue,
          contexts,
          register,
          note,
        })
      );
    };
  }

  const meta = family('Version and metadata');
  const shaderVersion = integer('ShaderVersion', 'version', 0, 4);
  meta(
    'MILKDROP_PRESET_VERSION',
    'version.preset',
    integer('PresetVersion', 'version', 0),
    null,
    'Version 200 uses a shared shader version. Later versions have independent stages.'
  );
  meta(
    'PSVERSION',
    'version.shader',
    shaderVersion,
    null,
    'Shared shader version. Zero requests fixed rendering.'
  );
  meta('PSVERSION_WARP', 'version.warp', shaderVersion, null, 'A positive version requires a warp body.');
  meta(
    'PSVERSION_COMP',
    'version.composite',
    shaderVersion,
    null,
    'Takes precedence over the shared composite version.'
  );
  meta(
    'fRating',
    'metadata.rating',
    domain('Rating', 'stars', 0, 5),
    null,
    'Preset rating. No drawing effect.'
  );

  const transform = family('Feedback and transform');
  transform(
    'fDecay',
    'feedback.decay',
    domain('Decay', 'gain per frame', 0, 1),
    0.98,
    'Fixed warp caps gain at one. Replay caps values below 0.9999 at 0.9375. EEL keeps the original value.',
    frame,
    'decay'
  );
  transform(
    'bTexWrap',
    'texture.wrap',
    domain('WrapMode', 'mode', 0, 1, 'flag'),
    1,
    'Zero clamps the texture, one repeats it. The animated wrap threshold is 0.0001.',
    frame,
    'wrap'
  );
  transform(
    'zoom',
    'transform.zoom',
    zoom,
    1,
    'The warp mesh takes the logarithm of this positive factor.',
    pixel,
    'zoom'
  );
  transform(
    'fZoomExponent',
    'transform.exponent',
    positive('Exponent', 'factor'),
    1,
    'Positive base raised to a radius-dependent power at each vertex.',
    pixel,
    'zoomexp'
  );
  transform(
    'rot',
    'transform.rotation',
    radians,
    0,
    'Rotation around the transform centre. A bare sign in a legacy file reads as zero.',
    pixel,
    'rot'
  );
  for (const axis of axes) {
    const centre = 'c' + axis,
      translation = 'd' + axis,
      scale = 's' + axis;
    transform(
      centre,
      'transform.centre.' + axis,
      position,
      0.5,
      'Pivot of the feedback transform.',
      pixel,
      centre
    );
    transform(
      translation,
      'transform.translation.' + axis,
      offset,
      0,
      'Translation of the sampled image.',
      pixel,
      translation
    );
    transform(
      scale,
      'transform.scale.' + axis,
      domain('Scale', 'factor', null, null, 'number', true),
      1,
      'Stretch divisor. Negative values reflect the image.',
      pixel,
      scale
    );
  }
  transform(
    'warp',
    'warp.amount',
    domain('WarpAmount', 'amplitude'),
    1,
    'Displacement amplitude on the feedback mesh.',
    pixel,
    'warp'
  );
  transform(
    'fWarpScale',
    'warp.scale',
    domain('WarpScale', 'factor'),
    1,
    'The renderer uses the reciprocal and treats zero as one.'
  );
  transform(
    'fWarpAnimSpeed',
    'warp.speed',
    domain('WarpSpeed', 'clock multiplier'),
    1,
    'Scales the time input of the warp oscillators.'
  );
  transform(
    'fWarpRotSpeed',
    'legacy.warp.rotationSpeed',
    domain('WarpRotationSpeed', 'legacy speed'),
    null,
    'Retained for compatibility. The general renderer reads rot for rotation.'
  );

  const wave = family('Built-in waveform');
  wave(
    'nWaveMode',
    'wave.mode',
    integer('WaveMode', 'mode', 0, 8),
    0,
    'Static geometry selector. The separate wave_mode register can hold fractional writes during a frame.',
    frame,
    'wave_mode'
  );
  wave(
    'bAdditiveWaves',
    'wave.additive',
    flag,
    0,
    'Add the waveform to the image instead of blending over it.'
  );
  wave('bWaveDots', 'wave.dots', flag, 0, 'Draw sample points individually.');
  wave('bWaveThick', 'wave.thick', flag, 0, 'Draw offset copies of the line.');
  wave(
    'bModWaveAlphaByVolume',
    'wave.modulateOpacity',
    flag,
    0,
    'Use the volume thresholds to fade the wave.'
  );
  wave(
    'bMaximizeWaveColor',
    'wave.maximiseColour',
    flag,
    1,
    'Normalise the peak colour channel when the peak exceeds 0.01.',
    frame,
    'wave_brighten'
  );
  wave(
    'fWaveAlpha',
    'wave.opacity',
    domain('WaveOpacity', 'gain', 0),
    0.8,
    'May exceed one. The final opacity is clamped after mode and volume scaling.',
    frame,
    'wave_a'
  );
  wave(
    'fWaveScale',
    'wave.scale',
    domain('WaveScale', 'gain'),
    1,
    'Global sample gain also applied to custom waves.'
  );
  wave('fWaveSmoothing', 'wave.smoothing', smoothing, 0.75, 'Weight of the preceding filtered sample.');
  wave(
    'fWaveParam',
    'wave.parameter',
    domain('WaveParameter', 'mode parameter'),
    0,
    'Authentic wraps values outside −1 to 1 in modes 0, 1 and 4.',
    frame,
    'wave_mystery'
  );
  const volume = domain('VolumeThreshold', 'relative volume', 0);
  wave(
    'fModWaveAlphaStart',
    'wave.volume.start',
    volume,
    0.75,
    'At or below this volume, the modulated wave is invisible.'
  );
  wave(
    'fModWaveAlphaEnd',
    'wave.volume.end',
    volume,
    0.95,
    'Full opacity threshold. The stereo path requires end above start when modulation is active.'
  );
  for (const c of [...rgb, ...axes]) {
    const colour = rgb.includes(c);
    const path = 'wave.' + (colour ? 'colour.' : 'position.') + c;
    const type = colour ? channel : position;
    const key = 'wave_' + c;
    wave(
      key,
      path,
      type,
      colour ? 1 : 0.5,
      colour
        ? 'Channel before optional peak normalisation.'
        : 'Position control interpreted by the selected wave mode.',
      frame,
      key
    );
    wave(
      'fWave' + c.toUpperCase(),
      'legacy.' + path,
      type,
      null,
      'Legacy spelling retained separately. The general renderer reads ' + key + '.'
    );
  }

  const border = family('Borders');
  for (const edge of ['outer', 'inner']) {
    const prefix = edge[0] + 'b_',
      path = 'border.' + edge + '.';
    border(
      prefix + 'size',
      path + 'size',
      domain('BorderWidth', 'normalised width', 0),
      0.01,
      'Width measured in preset coordinates.',
      frame,
      prefix + 'size'
    );
    for (const c of rgb) {
      border(
        prefix + c,
        path + 'colour.' + c,
        channel,
        edge === 'inner' ? 0.25 : 0,
        'Border colour channel.',
        frame,
        prefix + c
      );
    }
    border(prefix + 'a', path + 'opacity', alpha, 0, 'Zero hides this border.', frame, prefix + 'a');
  }

  const motion = family('Motion vectors');
  motion('bMotionVectorsOn', 'motion.enabled', flag, 0, 'Provides the initial opacity when mv_a is absent.');
  for (const axis of axes) {
    // Mleko intentionally retains fractional cells below the next integer.
    const count = domain('GridCount', 'cells', 0);
    motion(
      'nMotionVectors' + axis.toUpperCase(),
      'motion.grid.' + axis,
      count,
      axis === 'x' ? 12 : 9,
      'Fractional cells adjust spacing. The draw caps the grid at 64 columns and 48 rows.',
      frame,
      'mv_' + axis
    );
    motion(
      'mv_' + axis,
      'legacy.motion.grid.' + axis,
      count,
      null,
      'Preserved file entry. The register of the same name is seeded by nMotionVectors' +
        axis.toUpperCase() +
        '.'
    );
    motion(
      'mv_d' + axis,
      'motion.offset.' + axis,
      offset,
      0,
      'Offsets vector origins in texture space.',
      frame,
      'mv_d' + axis
    );
  }
  motion(
    'mv_l',
    'motion.length',
    domain('VectorLength', 'factor'),
    0.9,
    'Scales the displacement from the previous warp.',
    frame,
    'mv_l'
  );
  for (const c of rgb)
    motion('mv_' + c, 'motion.colour.' + c, channel, 1, 'Vector colour channel.', frame, 'mv_' + c);
  motion(
    'mv_a',
    'motion.opacity',
    alpha,
    null,
    'Defaults to bMotionVectorsOn. Vector drawing is suppressed on resize.',
    frame,
    'mv_a'
  );

  const blur = family('Blur');
  for (const level of [1, 2, 3]) {
    const path = 'blur[' + level + '].range.';
    const bound = domain('BlurBound', 'intensity');
    blur(
      'b' + level + 'n',
      path + 'min',
      bound,
      0,
      'Lower intensity bound. Later levels inherit the parent minimum as a floor.'
    );
    blur(
      'b' + level + 'x',
      path + 'max',
      bound,
      1,
      'Upper intensity bound. Later levels inherit the parent maximum as a ceiling.'
    );
  }
  blur(
    'b1ed',
    'blur[1].edgeDarken',
    domain('EdgeDarkening', 'fraction', 0, 1),
    0.25,
    'Darkens edges on the first blur level.'
  );

  const display = family('Display and video echo');
  display(
    'fGammaAdj',
    'display.gamma',
    domain('Gamma', 'gain', 0, 8),
    2,
    'Classic display uses the static gain. EEL clamps gamma to 0–8 after frame equations.',
    frame,
    'gamma'
  );
  display(
    'fVideoEchoZoom',
    'echo.zoom',
    zoom,
    2,
    'Classic echo needs a positive zoom. EEL clamps its separate register to 0.001–1000.',
    frame,
    'echo_zoom'
  );
  display(
    'fVideoEchoAlpha',
    'echo.opacity',
    alpha,
    0,
    'Classic display mixes the reflected image when the static opacity exceeds 0.001.',
    frame,
    'echo_alpha'
  );
  display(
    'nVideoEchoOrientation',
    'echo.orientation',
    integer('EchoOrientation', 'mode', 0, 3),
    0,
    'Classic display truncates the static value and folds positive values modulo four.',
    frame,
    'echo_orient'
  );
  display(
    'bDarkenCenter',
    'display.darkenCentre',
    flag,
    0,
    'Darken the centre before drawing the borders.',
    frame,
    'darken_center'
  );
  for (const effect of ['brighten', 'darken', 'solarize', 'invert']) {
    display(
      'b' + effect[0].toUpperCase() + effect.slice(1),
      'display.' + effect,
      flag,
      0,
      'Classic display uses the static flag. The numeric frame register resets each frame.',
      frame,
      effect
    );
  }
  display(
    'bRedBlueStereo',
    'legacy.display.redBlueStereo',
    flag,
    0,
    'Retained stereo flag. The fixed stereo path accepts zero only.'
  );
  display(
    'fShader',
    'legacy.display.shader',
    domain('ShaderAmount', 'legacy amount'),
    null,
    'Retained shading control. Programmable stages use their own version fields.'
  );

  for (let slot = 0; slot < 4; slot++) {
    const customWave = family('Custom waveform', slot, 'wavecode_' + slot + '_', 'waves[' + slot + '].');
    function w(key, path, type, value, note, contexts = waveFrame) {
      customWave(key, path, type, value, note, contexts, key.toLowerCase());
    }
    w(
      'enabled',
      'enabled',
      flag,
      0,
      'Static slot switch. Disabled initialisers may still advance the random stream.'
    );
    w(
      'samples',
      'samples',
      integer('SampleCount', 'points', 0, 512),
      512,
      'Authentic allows frame changes and skips counts below two. Replay limits PCM to 480 and subtracts separation.'
    );
    w(
      'sep',
      'separation',
      integer('Separation', 'samples', 0),
      0,
      'Authentic trims the upper spectrum bins only. Replay also separates PCM channels.'
    );
    w('bSpectrum', 'spectrum', flag, 0, 'Select spectral bins instead of PCM samples.');
    w('bUseDots', 'dots', flag, 0, 'Draw sample points individually.');
    w('bDrawThick', 'thick', flag, 0, 'Thicken connected lines only.');
    w('bAdditive', 'additive', flag, 0, 'Use additive blending for this wave.');
    w('scaling', 'scale', domain('WaveScale', 'gain'), 1, 'Multiplies the global fWaveScale.');
    w('smoothing', 'smoothing', smoothing, 0, 'Controls forward and backward sample filtering.');
    for (const c of rgb)
      w(c, 'colour.' + c, channel, 1, 'Default for each point before its equations run.', wavePoint);
    w('a', 'opacity', alpha, 1, 'Default opacity for each point before its equations run.', wavePoint);

    const customShape = family('Custom shape', slot, 'shapecode_' + slot + '_', 'shapes[' + slot + '].');
    function s(key, path, type, value, note) {
      customShape(key, path, type, value, note, shapeFrame, key.toLowerCase());
    }
    s(
      'enabled',
      'enabled',
      flag,
      0,
      'Static slot switch. Disabled initialisers may still advance the random stream.'
    );
    s(
      'sides',
      'sides',
      integer('SideCount', 'sides', 3, 100),
      4,
      'A frame equation can change the polygon for each instance.'
    );
    s('additive', 'additive', flag, 0, 'A frame equation can select the blend mode per instance.');
    s(
      'thickOutline',
      'thickOutline',
      flag,
      0,
      'Authentic requires the exact thickOutline spelling. Replay ignores case. Outline thickness is static.'
    );
    s('textured', 'textured', flag, 0, 'A frame equation can enable texture sampling per instance.');
    s(
      'num_inst',
      'instances',
      integer('InstanceCount', 'instances', 1, 1024),
      1,
      'Static number of invocations per frame.'
    );
    for (const axis of axes)
      s(axis, 'centre.' + axis, position, 0.5, 'Shape centre in normalised coordinates.');
    s('rad', 'radius', domain('Radius', 'normalised radius', 0), 0.1, 'Radius before aspect correction.');
    s('ang', 'rotation', radians, 0, 'Rotation relative to the polygon’s initial quarter-pi offset.');
    s('tex_ang', 'texture.rotation', radians, 0, 'Rotation of the texture coordinates.');
    s('tex_zoom', 'texture.zoom', zoom, 1, 'Positive divisor for texture sampling offsets.');
    for (const [prefix, suffix, name, defaults] of [
      ['', '', 'fill', [1, 0, 0, 1]],
      ['', '2', 'edge', [0, 1, 0, 0]],
      ['border_', '', 'border', [1, 1, 1, 0]],
    ]) {
      for (const [i, c] of [...rgb, 'a'].entries()) {
        s(
          prefix + c + suffix,
          name + '.' + (c === 'a' ? 'opacity' : 'colour.' + c),
          c === 'a' ? alpha : channel,
          defaults[i],
          'Colour or opacity at the polygon ' + name + '.'
        );
      }
    }
  }
  return Object.freeze(fields);
}
