# Adding the player to OBS

The video player lives at `/video`. Add it to OBS (or any streaming software with a browser source, such as Streamlabs or Meld) like this:

1. In OBS, add a new **Browser** source to your scene.
2. Set the URL to `http://localhost:8085/video`. If Always On TV runs on another machine, use that machine's IP address instead of `localhost`, for example `http://192.168.1.50:8085/video`.
3. Set the width to `1920` and the height to `1080`, or to your canvas size.
4. Tick **Control audio via OBS** so the video's audio shows up in the OBS audio mixer.
5. Click **OK**.

If the web password is enabled, the source first shows the login prompt:

1. Select the browser source and click **Interact** below the preview.
2. Type your password into the prompt and confirm. OBS keeps it in a cookie for one year, so you only do this once.

To show only the video, hide the navigation bar and the player controls:

1. Open **Interact** again and click once on the player.
2. Press `k`. This hides the navigation bar and the controls and makes the player fill the source. Press `k` again to bring them back.
3. Close the Interact window.

OBS remembers this, so the player stays clean after the source reloads or OBS restarts. Press `c` in Interact mode to show or hide only the player controls.
