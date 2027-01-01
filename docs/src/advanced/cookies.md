# YouTube cookies

Sometimes YouTube wants you to "confirm you're not a bot", and then videos can't be added or played. This happens a lot on servers. With the cookies of a logged-in YouTube account, you can usually get past it.

1. Install a browser extension that exports cookies in the Netscape format, for example "Get cookies.txt LOCALLY".
2. Log into YouTube in that browser with a separate account that you don't use for anything else. If you also use the account yourself, YouTube makes the cookies invalid very quickly.
3. Open youtube.com and export the cookies with the extension.
4. In Always On TV, open Settings > YouTube Access and click **Add cookies**. If you already have some, the button is called **Manage cookies**.
5. Choose the exported file or paste its contents, then click **Save cookies**.

You don't need to restart anything.

> [!WARNING]
> Keep the exported file to yourself. Anyone who has it can use your YouTube account.

Cookies expire at some point. When that happens, a banner in Always On TV asks you to export new ones.

If you can't use the web interface, save the file as `cookies.txt` in the `data` folder instead (`Server/data` if you installed from source).
