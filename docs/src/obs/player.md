# Adding the player to OBS

The player is a web page that you add to OBS as a browser source. Other streaming software with browser sources, such as Streamlabs or Meld, works too.

1. Add a new **Browser** source to your scene in OBS.
2. Enter `http://localhost:8085/video` as the URL.
3. Set the width to `1920` and the height to `1080`, or use your own canvas size.
4. Tick **Control audio via OBS**, so you can change the volume in the audio mixer.
5. Click **OK**.

If Always On TV runs on another machine, replace `localhost` with the IP address of that machine, for example `http://192.168.1.50:8085/video`.

## Log in

If you use a password, the source shows the login first:

1. Select the source and click **Interact** below the preview.
2. Enter your password and click **Log in**.

OBS remembers it for about a year.

## Hide the controls

Your viewers should only see the video, so hide everything else:

1. Click **Interact** again, then click once on the player.
2. Press `k` on your keyboard. The sidebar and the controls disappear, and the video fills the whole source.
3. Close the window.

OBS remembers this as well, even after a restart. Press `k` again if you want everything back, or `c` to show or hide only the player controls.

Next, you can let Always On TV [look after your stream](automation.md).
