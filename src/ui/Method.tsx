import type { ReactNode } from 'react'
import bench from '../data/benchmark.json'
import { LIMITS, MIN_WINDOW, WINDOW } from '../dsp/analyze.ts'
import { Face } from './Face.tsx'
import { ChannelFigure, ExtractionFigure, Fig, PeakFigure } from './Figures.tsx'

const show = (v: number | null, unit = '') => (v === null ? '–' : `${v}${unit}`)

const STEPS = ['Find skin', 'Average each frame', 'Separate blood from light', 'Find the rhythm', 'Decide whether to say it']

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <section className="step" id={`step-${n}`}>
      <h2><span>{n}</span>{STEPS[n - 1]}</h2>
      {children}
    </section>
  )
}

export function Method() {
  return (
    <div className="article-wrap">
      <nav className="contents" aria-label="On this page">
        <ol>{STEPS.map((s, i) => <li key={s}><a href={`#/method/${i + 1}`}>{s}</a></li>)}</ol>
        <ul>
          <li><a href="#/method/evidence">Evidence</a></li>
          <li><a href="#/method/limits">Limits</a></li>
          <li><a href="#/method/privacy">Privacy</a></li>
          <li><a href="#/method/sources">Sources</a></li>
        </ul>
      </nav>
      <article className="article">
        <h1>How a camera sees a pulse</h1>
        <p className="lead">
          Each heartbeat pushes blood into the small vessels of your face. Blood absorbs green light, so your skin
          darkens and shifts in colour, usually by less than 1%. You cannot see it. A camera can,
          once thousands of pixels are averaged. The technique is called remote photoplethysmography.
        </p>

        <Step n={1}>
          <p>
            A small neural network marks 478 points on the face. They outline the forehead and both cheeks, which have good
            blood supply and move little. Eyes, mouth, brows and hair are left out. Two patches of background are measured as well, for step 5.
          </p>
          <Fig n={1} caption="Three patches of skin, and the background they are compared with."><div className="plate"><Face labels /></div></Fig>
        </Step>

        <Step n={2}>
          <p>
            Every frame is reduced to a few averages, then discarded. Averaging matters: with N pixels, random sensor noise shrinks by about √N.
          </p>
          <p>
            Cameras deliver frames unevenly, so each average keeps the time its frame was captured. The series is then placed on an even
            30 Hz grid. Assuming a fixed frame rate instead would shift the result. This project’s first version did that.
          </p>
        </Step>

        <Step n={3}>
          <p>
            Light and movement change the skin’s brightness far more than blood does. But they change red, green and blue by the same proportion,
            and blood does not. The POS method uses only differences in which equal changes cancel.
          </p>
          <Fig n={2} caption="Relative change of each colour channel, from the skin model behind POS. The two differences X and Y ignore light and keep blood."><ChannelFigure /></Fig>
          <details>
            <summary>The formula</summary>
            <pre>{`X = G − B
Y = G + B − 2R
pulse = X + (σX / σY) · Y`}</pre>
            <p>
              R, G and B are each divided by their mean over a sliding 1.6-second window. σ is the standard deviation in that window. The ratio
              scales Y so that disturbances left in both cancel. A second method, CHROM, uses other differences and serves as a cross-check.
            </p>
          </details>
          <Fig n={3} caption="Twelve seconds of a simulated subject who moves slightly, before and after. Each line is scaled to its own height."><ExtractionFigure /></Fig>
        </Step>

        <Step n={4}>
          <p>
            A Fourier transform of the last {WINDOW} seconds shows how strongly each rate from 42 to 210 BPM is present.
            The highest peak is the candidate.
          </p>
          <details>
            <summary>How precise can {WINDOW} seconds be?</summary>
            <p>
              Two rhythms less than about 5 BPM apart merge into one peak, because resolution is one divided by the window length.
              A single clean rhythm can be located more finely than that. A longer window would separate better and react more slowly.
            </p>
          </details>
        </Step>

        <Step n={5}>
          <p>
            Something is always the highest peak, even for a photograph. So finding one proves nothing, and most of the work goes into this step.
          </p>
          <Fig n={4} caption="The same analysis of two simulated subjects. Both give a rate. Only one has a heart."><PeakFigure /></Fig>
          <p>A number is shown only if all of this holds:</p>
          <ul>
            <li>at least {MIN_WINDOW} seconds of evenly timed, well-exposed video, with the head still</li>
            <li>a peak at least {LIMITS.minSnrDb} dB stronger than everything else</li>
            <li>two of three skin regions, and both methods, within {LIMITS.agreeBpm} BPM of each other</li>
            <li>an estimate that holds for four seconds</li>
            <li>a background that does not share the rhythm</li>
          </ul>
          <p>
            The last one is a negative control, as in a laboratory. The wall has no blood in it. If it changes colour in time with your face,
            the cause is the light.
          </p>
        </Step>

        <section id="step-evidence">
          <h2>Evidence</h2>
          <p>Two public clips of real people, recorded with a contact sensor, were played through this app and compared window by window.</p>
          <div className="scroll">
            <table>
              <thead><tr><th>Clip</th><th>Sensor</th><th>Mean error before checks</th><th>Number shown</th></tr></thead>
              <tbody>
                <tr><td>Home, daylight, 12 s</td><td>76 BPM</td><td>1.4 BPM</td><td>Never, too short</td></tr>
                <tr><td>Dim shopping centre, 21 s</td><td>58–63 BPM</td><td>0.4 BPM</td><td>19 of 25 windows</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            So the method works on real video. Two people are far too few to state an accuracy. Both have light skin and sat still.
            The background check was redesigned after it wrongly rejected the first clip, so that clip is no independent test of it. In the second it withheld
            six correct estimates.
          </p>
          <p>
            Simulation can answer a different question: how often is it fooled? A simulated face without a pulse got a number
            in at most {Math.max(...bench.rows.filter((r) => !r.truth).map((r) => r.shownPct))}% of windows. The first version gave one every time.
          </p>
          <details>
            <summary>All simulation results</summary>
            <p>{bench.trials} subjects per row, true rates from 50 to 140 BPM. This tests the calculation, not accuracy on people.</p>
            <div className="scroll">
              <table>
                <thead><tr><th>With a pulse</th><th>Time shown</th><th>Mean error</th><th>First version’s error</th></tr></thead>
                <tbody>
                  {bench.rows.filter((r) => r.truth).map((r) => (
                    <tr key={r.name}><td>{r.name}</td><td>{r.shownPct}%</td><td>{show(r.mae, ' BPM')}</td><td>{show(r.v1Mae, ' BPM')}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="scroll">
              <table>
                <thead><tr><th>Without a pulse</th><th>Time a number was shown</th><th>Subjects affected</th><th>First version</th></tr></thead>
                <tbody>
                  {bench.rows.filter((r) => !r.truth).map((r) => (
                    <tr key={r.name}><td>{r.name}</td><td>{r.shownPct}%</td><td>{r.trialsShownPct}%</td><td>{r.v1ShownPct}%</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section id="step-limits">
          <h2>Limits</h2>
          <ul>
            <li>It is not a medical device and cannot detect heart conditions. An irregular heartbeat breaks its assumption of one steady rhythm.</li>
            <li>Darker skin returns less light, so the signal is weaker. In simulation the number is withheld far more often. Published studies report larger errors, and this app has not been tested for it on real people.</li>
            <li>Movement, talking, make-up, beards, glare, low light and video compression all weaken the signal.</li>
            <li>Passing every check means the signal is consistent. It does not prove the number is right.</li>
          </ul>
        </section>

        <section id="step-privacy">
          <h2>Privacy</h2>
          <p>
            There is no server to send video to. Frames are averaged and discarded in this tab. The page also tells your browser to refuse connections
            to any other site. That has a practical use: the face-tracking library tries to send usage statistics to Google, and your browser blocks it.
          </p>
        </section>

        <section id="step-sources" className="sources">
          <h2>Sources</h2>
          <ul>
            <li>Wang, den Brinker, Stuijk, de Haan. <i>Algorithmic Principles of Remote PPG.</i> IEEE Trans. Biomedical Engineering 64(7), 2017. The POS method.</li>
            <li>de Haan, Jeanne. <i>Robust Pulse Rate from Chrominance-Based rPPG.</i> IEEE Trans. Biomedical Engineering 60(10), 2013. CHROM, and the signal-to-noise measure.</li>
            <li>Wu et al. <i>Eulerian Video Magnification.</i> ACM Trans. Graphics 31(4), 2012. The idea behind this project’s first version.</li>
            <li>Real clips: examples from <a href="https://github.com/Rouast-Labs/vitallens-python/tree/main/examples">vitallens-python</a>. The second comes from the VitalVideos dataset.</li>
          </ul>
        </section>
      </article>
    </div>
  )
}
