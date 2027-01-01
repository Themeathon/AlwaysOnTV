# Adding the player to OBS

The player is a web page that you add to OBS as a browser source. Other streaming software with browser sources, such as Streamlabs or Meld, works too.

1. In Always On TV, open Settings > OBS Setup and click **Create player link**.
2. Click **Copy**.
3. Add a new **Browser** source to your scene in OBS and paste the link as the URL.
4. Set the width to `1920` and the height to `1080`, or use your own canvas size.
5. Tick **Control audio via OBS**, so you can change the volume in the audio mixer.
6. Click **OK**.

That's all. The link needs no password and shows only the video.

If Always On TV runs on another machine, replace `localhost` in the link with the IP address of that machine, for example `192.168.1.50`.

> [!TIP]
> You can also drag **Drag me into OBS** into the OBS window. OBS then creates the source with the right size, and you only have to tick **Control audio via OBS** in its properties. If nothing happens, copy the link instead.

Next, you can let Always On TV [look after your stream](automation.md).

## Replace or delete the link

Anyone who has the link and can reach Always On TV can open the player, so its key is hidden in the settings. Click the eye next to the link to show or hide it; **Copy** always copies the whole link. The link can't open your settings or your library.

Did it end up in the wrong hands? Click **New link**. The old link stops working right away, so paste the new one into OBS. **Delete link** turns it off completely. Changing your web password doesn't affect the link.

## Without a player link

You can also use `http://localhost:8085/video` as the URL. OBS remembers both of these steps, even after a restart:

1. If you use a password, select the source, click **Interact** below the preview and log in. You have to do this again about once a year, and whenever you change the password.
2. Click **Interact**, click once on the player and press `k` on your keyboard. The sidebar and the controls disappear. Press `k` again if you want everything back, or `c` to show or hide only the player controls.
