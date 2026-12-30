import bench from '../data/benchmark.json'
import { LIMITS, MIN_WINDOW, WINDOW } from '../dsp/analyze.ts'

const show = (v: number | null, unit = '') => (v === null ? '–' : `${v}${unit}`)

export function Method() {
  return (
    <article className="article">
      <h1>From skin colour to a number, or to silence</h1>
      <p>
        Each heartbeat pushes blood into the small vessels of your face. Haemoglobin absorbs green light strongly,
        so for a moment your skin gets very slightly darker and changes hue. The change is usually below 1%: too small to see,
        large enough to measure once thousands of pixels are averaged. This is called remote photoplethysmography, or rPPG.
      </p>

      <h2>The steps</h2>
      <h3>1. Find skin that moves little</h3>
      <p>
        A neural network places 478 landmarks on the face. They outline the forehead and both cheeks and avoid eyes, mouth, brows and hair.
        It runs in the background at its own speed, while every camera frame is still measured. The pulse needs each frame; the outline does not.
      </p>
      <h3>2. Average, using real timestamps</h3>
      <p>
        Averaging a region of N pixels cuts random sensor noise by about √N. Each average is stored with the time its frame was captured,
        then interpolated onto an even 30 Hz grid, because a Fourier transform assumes even spacing and cameras do not provide it.
      </p>
      <h3>3. Separate blood from brightness</h3>
      <p>
        If you move or a cloud passes, red, green and blue change by the same proportion. Blood changes them by different proportions.
        The POS method divides each channel by its recent average, then looks only along directions where equal changes cancel:
      </p>
      <pre>{`X = G − B
Y = G + B − 2R
pulse = X + (σX / σY) · Y      in sliding 1.6 s windows`}</pre>
      <p>A second method, CHROM, starts from a different assumption about skin and serves as a cross-check.</p>
      <h3>4. Find the rhythm</h3>
      <p>
        The last {WINDOW} seconds are filtered to 42–210 BPM and turned into a spectrum. The highest peak is the candidate.
        A {WINDOW}-second window can only separate two rhythms that are about 5 BPM apart, though a single clean rhythm can be placed more finely.
      </p>
      <h3>5. Decide whether to say it</h3>
      <p>
        A spectrum always has a highest peak, even for a brick wall. So a candidate is shown only if at least {MIN_WINDOW} seconds of evenly timed,
        well-exposed, still video give a peak {LIMITS.minSnrDb} dB above the rest, at least two skin regions and both methods agree within {LIMITS.agreeBpm} BPM,
        and the estimate holds for four seconds.
      </p>
      <p>
        The last check is a negative control, as in a laboratory experiment. The wall behind you has no blood in it.
        If its colour changes at the same rate as your face, the cause is the light, and the reading is withheld.
      </p>

      <h2>Evidence on real people</h2>
      <p>
        Two short public clips with contact-sensor recordings were played through this app and compared window by window.
        That shows the pipeline works on real video. It is far too little to state an accuracy.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Clip</th><th>Length</th><th>Contact sensor</th><th>Mean error before checks</th><th>Shown</th></tr></thead>
          <tbody>
            <tr><td>1, home, daylight</td><td>12 s</td><td>76 BPM</td><td>1.4 BPM</td><td>never: clip too short to settle</td></tr>
            <tr><td>2, dim shopping centre</td><td>21 s</td><td>58–63 BPM</td><td>0.4 BPM</td><td>19 of 25 windows</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        Both people have light skin and sat still. The background control was redesigned after it wrongly rejected clip 1, so clip 1 is not an independent test of it.
        In clip 2 it caused the six withheld windows, although the estimates were right.
      </p>

      <h2>Evidence from simulation</h2>
      <p>
        {bench.trials} simulated subjects per row, with true rates from 50 to 140 BPM. This tests the maths and the release checks, not accuracy on people.
        “v1” is the original pulseDetect algorithm on the same input. It always shows a number.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Condition</th><th>Time shown</th><th>Mean error when shown</th><th>Mean error of v1</th></tr></thead>
          <tbody>
            {bench.rows.filter((r) => r.truth).map((r) => (
              <tr key={r.name}><td>{r.name}</td><td>{r.shownPct}%</td><td>{show(r.mae, ' BPM')}</td><td>{show(r.v1Mae, ' BPM')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>With no heartbeat present, any number is wrong. This is how often one slipped through:</p>
      <div className="scroll">
        <table>
          <thead><tr><th>Condition</th><th>Time a number was shown</th><th>Subjects affected</th><th>v1</th></tr></thead>
          <tbody>
            {bench.rows.filter((r) => !r.truth).map((r) => (
              <tr key={r.name}><td>{r.name}</td><td>{r.shownPct}%</td><td>{r.trialsShownPct}%</td><td>{r.v1ShownPct}%</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>What it cannot do</h2>
      <ul>
        <li>It is not a medical device, and it cannot detect heart conditions. An irregular heartbeat breaks its assumption of one steady rhythm.</li>
        <li>Darker skin returns less light, so the signal is weaker. In simulation the reading is withheld far more often. Published studies report larger errors for darker skin, and this app has not been tested for it on real people.</li>
        <li>Movement, talking, make-up, beards, glasses glare, low light and heavy video compression all reduce the signal.</li>
        <li>Passing every check means the signal is consistent. It does not prove that the number is right.</li>
      </ul>

      <h2>Privacy</h2>
      <p>
        There is no server to send video to: this site is a set of static files. Frames are read, averaged and discarded in this tab.
        The page also tells your browser to refuse connections to any other site. That matters in practice,
        because the face-tracking library tries to send usage statistics to Google, and your browser blocks it.
      </p>

      <h2>Sources</h2>
      <ul>
        <li>Wang, den Brinker, Stuijk, de Haan. Algorithmic Principles of Remote PPG. IEEE Trans. Biomedical Engineering 64(7), 2017. The POS method.</li>
        <li>de Haan, Jeanne. Robust Pulse Rate from Chrominance-Based rPPG. IEEE Trans. Biomedical Engineering 60(10), 2013. CHROM and the signal-to-noise measure.</li>
        <li>Wu et al. Eulerian Video Magnification. ACM Trans. Graphics 31(4), 2012. The idea behind the original pulseDetect.</li>
        <li>Real clips: example data of <a href="https://github.com/Rouast-Labs/vitallens-python/tree/main/examples">vitallens-python</a>; clip 2 comes from the VitalVideos dataset.</li>
      </ul>
    </article>
  )
}
