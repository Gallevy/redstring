---
name: visual-check
description: Look at the graph in a real browser after a change to drawing, layout, labels, motion or interaction. Use before calling visual work done, and to get before and after screenshots for a pull request.
---

# Look at it

1. Start `pnpm dev` in the background and open the address it prints. Stop it when you are done.
2. In a browser you can drive, screenshot each of these at a device pixel ratio of 2:
   - the 60 node graph, untouched
   - the same graph with a node in the middle traced
   - 2,000 nodes fitted, then zoomed in
3. Check in the pictures:
   - light runs from source to target on every link, including short and long curved ones
   - no text shows until a node is picked, and then its label is inside the view
   - the trace stands out, and the rest is dimmed but still visible
   - nodes are crisp at every zoom level
4. If the change could affect speed, count animation frames for three seconds at 100,000 nodes, before and after. Check the GPU name first (`UNMASKED_RENDERER_WEBGL`): with SwiftShader there is no GPU and the numbers mean nothing.
5. Report what you saw, including anything that looks off but isn't from this change. For a before picture, use `git stash` only if the working tree is yours alone; otherwise use a worktree of `origin/main`.
