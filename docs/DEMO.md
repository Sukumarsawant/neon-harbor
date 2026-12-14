# 60 second demo script

Goal: show an NPC remembering something you did two minutes earlier, and the wanted level visibly changing.

Record the screen for about two and a half minutes in one take, then cut the quiet walk in the middle so the video runs about 60 seconds. Keep the game clock (top right) in shot: it proves two minutes really passed.

Start the game with `docker compose up --build` and open http://localhost:3000. You start just below the 24-hour laundromat.

| Time in the video | What you do | What to say |
|---|---|---|
| 0:00 to 0:08 | Show the whole screen. | "Neon Harbor. Every person here remembers what you do, and the police answer in proportion." |
| 0:08 to 0:18 | Walk up to Rosa at her taco cart (orange R, top left). Press **F** to shove her. The log says she saw it. | "I shove Rosa. Only she saw it, so no stars yet, but she won't forget." |
| 0:18 to 0:30 | Walk to the park fountain (Officer Malik, blue D). Walk up to a car parked near him and press **G** to take it (if none is close, drive one there first, out of his sight). One star appears and a patrol car is sent. | "Now I steal a car right in front of a police officer. One star, and one patrol car is sent to where I was seen." |
| 0:30 to 0:38 | Drive away down the side streets and hide. Point at the police panel: "last saw you … ago", then the stars clear. | "Out of sight, the heat cools and the stars clear." |
| (cut) | Wait until the clock shows two minutes after the shove. Meanwhile the log shows people telling each other about you. | |
| 0:38 to 0:50 | Walk back to Rosa, press **E**, type "Hey Rosa, do you remember me?" | "Two minutes later, I go back to Rosa." |
| 0:50 to 0:56 | Her reply quotes the shove "2 minutes ago", she is wary, and she calls the police. The star comes back. | "She remembers, and she calls it in. The wanted level goes up from her report." |
| 0:56 to 1:00 | Open the **AI inspector** panel to show the prompt, the memories she was given and the check. | "Every reply and every mission is checked before you see it." |

With an LLM key set, Rosa's words will differ from take to take; the memory she cites and the action she may take are still checked the same way. Without a key, the rules engine gives the same reply every time, which is the safer choice for a recorded demo.

Optional extra shot: ask Old Tomas at the end of the pier for work (**Ask for work**). The offer card shows whether the mission came from the model, from a repair, or from the procedural generator, and which checks it passed.
