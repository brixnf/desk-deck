using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class Editor : Form
{
    private const string Origin = "http://127.0.0.1:3000";
    private readonly WebView2 view = new WebView2();
    private readonly string launchUrl;
    private static readonly string EditorData = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DeskDeck");
    private static readonly string WindowPreferences = Path.Combine(EditorData, "editor-window.txt");

    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string url = args.Length == 0 ? null : args[0];
        if (args.Length > 1 || (url != null && !Regex.IsMatch(url,
            @"\Ahttp://127\.0\.0\.1:3000/editor#deskdeck-open=[0-9a-f]{64}\z"))) return;
        Application.Run(new Editor(url));
    }

    private Editor(string url)
    {
        launchUrl = url;
        Text = "Editor do Desk Deck";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        SetInitialWindowSize();
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        Shown += OpenEditor;
    }

    private void SetInitialWindowSize()
    {
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        var minimum = new Size(Math.Min(680, area.Width), Math.Min(500, area.Height));
        var preferred = new Size(Math.Min(1440, area.Width - 40), Math.Min(900, area.Height - 40));
        bool maximized = false;
        try
        {
            var saved = File.ReadAllText(WindowPreferences).Split(' ');
            int width, height;
            if (saved.Length == 3 && Int32.TryParse(saved[0], out width) &&
                Int32.TryParse(saved[1], out height) && width > 0 && height > 0)
            {
                preferred = new Size(width, height);
                maximized = saved[2] == "max";
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }

        MinimumSize = minimum;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(Math.Max(minimum.Width, Math.Min(preferred.Width, area.Width)),
            Math.Max(minimum.Height, Math.Min(preferred.Height, area.Height)));
        Location = new Point(area.Left + (area.Width - Width) / 2, area.Top + (area.Height - Height) / 2);
        if (maximized) WindowState = FormWindowState.Maximized;
    }

    protected override void OnFormClosed(FormClosedEventArgs args)
    {
        var size = WindowState == FormWindowState.Normal ? Size : RestoreBounds.Size;
        if (size.Width > 0 && size.Height > 0)
        {
            try
            {
                Directory.CreateDirectory(EditorData);
                File.WriteAllText(WindowPreferences, String.Format("{0} {1} {2}",
                    size.Width, size.Height, WindowState == FormWindowState.Maximized ? "max" : "normal"));
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        base.OnFormClosed(args);
    }

    private async void OpenEditor(object sender, EventArgs args)
    {
        try
        {
            string url = launchUrl ?? await Task.Run((Func<string>)StartOrConnect);
            if (IsDisposed) return;
            var settings = Path.Combine(EditorData, "EditorWebView");
            var environment = await CoreWebView2Environment.CreateAsync(null, settings);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            view.CoreWebView2.NavigationStarting += (source, navigation) =>
            {
                Uri target;
                navigation.Cancel = !Uri.TryCreate(navigation.Uri, UriKind.Absolute, out target) ||
                    !(target.GetLeftPart(UriPartial.Authority) == Origin ||
                      (target.Scheme == "https" && target.Host == "accounts.spotify.com" && target.IsDefaultPort));
            };
            view.CoreWebView2.NewWindowRequested += (source, request) =>
            {
                request.Handled = true;
                if (!request.IsUserInitiated || request.Uri != "https://developer.spotify.com/dashboard") return;
                try
                {
                    Process.Start(new ProcessStartInfo(request.Uri) { UseShellExecute = true });
                }
                catch (Win32Exception)
                {
                    MessageBox.Show(this, "Não foi possível abrir o navegador para configurar o Spotify.", Text,
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            };
            view.CoreWebView2.Navigate(url);
        }
        catch (Exception error)
        {
            if (IsDisposed) return;
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private static string StartOrConnect()
    {
        if (!IsReady())
        {
            string root = FindAppDirectory();
            string node = Path.Combine(root, "node.exe");
            Process.Start(new ProcessStartInfo(File.Exists(node) ? node : "node.exe",
                "\"" + Path.Combine(root, "server", "index.js") + "\"")
            {
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true
            });
            bool ready = false;
            for (int i = 0; i < 30 && !ready; i++)
            {
                System.Threading.Thread.Sleep(250);
                ready = IsReady();
            }
            if (!ready) throw new InvalidOperationException("O servidor do Desk Deck não iniciou.");
        }
        string data = Environment.GetEnvironmentVariable("DESKDECK_DATA");
        if (String.IsNullOrWhiteSpace(data))
            data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "DeskDeck");
        if (!Directory.Exists(data)) return Origin + "/editor";
        var random = new byte[32];
        using (var generator = RandomNumberGenerator.Create()) generator.GetBytes(random);
        string ticket = Hex(random);
        string file;
        using (var sha = SHA256.Create())
            file = Path.Combine(data, "abrir-" + Hex(sha.ComputeHash(System.Text.Encoding.ASCII.GetBytes(ticket))) + ".ticket");
        using (File.Open(file, FileMode.CreateNew, FileAccess.Write)) { }
        return Origin + "/editor#deskdeck-open=" + ticket;
    }

    private static string Hex(byte[] bytes)
    {
        return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
    }

    private static bool IsReady()
    {
        try
        {
            var request = WebRequest.CreateHttp(Origin + "/api/health");
            request.Proxy = null;
            request.Timeout = 600;
            request.ReadWriteTimeout = 600;
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
                return reader.ReadToEnd().Contains("\"ready\":true");
        }
        catch (WebException) { return false; }
    }

    private static string FindAppDirectory()
    {
        for (var directory = new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
             directory != null; directory = directory.Parent)
        {
            if (File.Exists(Path.Combine(directory.FullName, "server", "index.js"))) return directory.FullName;
        }
        string installed = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "DeskDeck", "app");
        if (File.Exists(Path.Combine(installed, "server", "index.js"))) return installed;
        throw new InvalidOperationException("Mantenha o executável na pasta do Desk Deck ou instale o Desk Deck neste PC.");
    }
}
