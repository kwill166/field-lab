# Field Lab

A browser-based 3D sandbox for arranging magnetic components and visualizing simplified motion.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` to create the production bundle.

## Use

- Click a component in the palette to add it, or drag it into the scene.
- Click a scene object to select it; edit its mass, field power, polarity, or X position in the inspector.
- Use the simulation controls to play, step, change speed, or reset. Drag the scene to orbit and scroll to zoom.
- To try the conceptual launcher animation, add a coil launcher and test payload, select the payload, then run the simulation.
- Save stores the current component arrangement in this browser; it is restored on the next visit.

The magnetic forces and launcher pulse are intentionally simplified, illustrative behaviors. Telemetry is not calibrated for real equipment and must not be used to design or build a real device.
