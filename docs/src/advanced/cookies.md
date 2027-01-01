# YouTube cookies

Sometimes YouTube wants you to "confirm you're not a bot", and then videos can't be added or played. This happens a lot on servers. With the cookies of a logged-in YouTube account, you can usually get past it.

1. Install a browser extension that exports cookies in the Netscape format, for example "Get cookies.txt LOCALLY", and allow it in private windows.
2. Open a private window and log into YouTube with a second account, not your normal one.
3. In the same tab, open `youtube.com/robots.txt` and export the cookies with the extension.
4. Close the private window right away, without logging out.
5. In Always On TV, open Settings > YouTube Access and click **Add cookies**. If you already have some, the button is called **Manage cookies**.
6. Choose the exported file or paste its contents, then click **Save cookies**.

You don't need to restart anything.

## Why a second account

YouTube keeps replacing the cookies of an account that is open in a browser. The cookies you gave Always On TV are then out of date, and videos stop playing again. That's why your normal account doesn't work well for this: you open it all the time.

So create a second account just for Always On TV, and don't open it in a browser after the export. Your normal account isn't affected, and you can go on using YouTube with it as always.

## Good to know

> [!WARNING]
> Keep the exported file to yourself. Anyone who has it can use your YouTube account.

Cookies expire at some point. When that happens, a banner in Always On TV asks you to export new ones.

If you can't use the web interface, save the file as `cookies.txt` in the `data` folder instead (`Server/data` if you installed from source).
