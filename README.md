# Brownian Diffusion Simulator

Interactive side-by-side Brownian motion simulation for low vs high viscosity media.

## Features
- Two simultaneous environments: lower and higher viscosity
- Live controls for:
  - Temperature (K)
  - Bead diameter (40-500 nm)
  - Lower viscosity (mPa*s)
  - Higher viscosity (mPa*s)
  - Bead count (1-500)
- Buttons for pause/resume, reset positions, and applying bead count changes
- Trail mode selector with explicit Fade and Persistent options (persistent tracks remain until reset/new seed generation)
- Real-time diffusion coefficient and mean squared displacement (MSD) readouts
- Smaller 2D field of view (8 um radius) so diffusion differences are easier to see

## Run
Open `index.html` directly, or run a local server:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Model
The simulation uses the Stokes-Einstein relationship:

- `D = k_B T / (6 pi eta r)`
- Brownian 2D step width over `dt`: `sigma = sqrt(2 D dt)`
