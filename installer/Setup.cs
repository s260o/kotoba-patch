using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

internal class SetupWindow : Form
{
    readonly Label status = new Label();
    readonly Button apply = new Button(), restore = new Button(), launch = new Button();
    readonly ProgressBar progress = new ProgressBar();
    bool busy;
    string install;

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SetupWindow());
    }

    SetupWindow() {
        Text = "Kotoba Patch v" + ReleaseInfo.Version;
        Font = new Font("Yu Gothic UI", 10);
        AutoScaleMode = AutoScaleMode.Dpi;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(536, 308);
        var title = new Label { Text = "Antigravity IDE を日本語化", Font = new Font(Font, FontStyle.Bold),
            AutoSize = true, Location = new Point(22, 18) };
        var info = new Label { Text = "対応：Antigravity IDE " + ReleaseInfo.Ide + " ／ バックエンド " + ReleaseInfo.Backend + " ／ Windows x64\n作業を保存し、IDE を閉じてから「日本語化する」を押してください。",
            Location = new Point(22, 54), Size = new Size(494, 54) };
        var detail = new Label { Text = "設定とチャットの翻訳で agy.exe の Google 署名が無効になります。元のファイルは自動でバックアップされます。初回の言語パック取得にはインターネット接続が必要です。",
            Location = new Point(22, 118), Size = new Size(494, 68) };
        status.SetBounds(22, 190, 492, 30);
        status.Text = "日本語化するか、適用済みのパッチを元に戻せます。";
        progress.SetBounds(22, 225, 492, 7);
        progress.Visible = false;
        apply.Text = "日本語化する"; restore.Text = "元に戻す"; launch.Text = "IDE を起動";
        apply.SetBounds(244, 254, 137, 37); restore.SetBounds(391, 254, 123, 37); launch.SetBounds(22, 254, 116, 37);
        launch.Visible = false;
        Controls.AddRange(new Control[] { title, info, detail, status, progress, apply, restore, launch });
        AcceptButton = apply;
        apply.Click += async (s, e) => await Run("apply");
        restore.Click += async (s, e) => await Run("restore");
        launch.Click += (s, e) => {
            try {
                var p = new ProcessStartInfo(Path.Combine(install, "Antigravity IDE.exe")) { UseShellExecute = false };
                p.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
                Process.Start(p);
                Close();
            } catch (Exception error) { ShowError(error.Message); }
        };
        FormClosing += (s, e) => { if (busy) e.Cancel = true; };
    }

    string FindInstall() {
        string local = Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        foreach (string parent in new[] { Path.Combine(local, "Programs"),
                 Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) }) {
            var folder = Path.Combine(parent, "Antigravity IDE");
            if (File.Exists(Path.Combine(folder, "Antigravity IDE.exe"))) return folder;
        }
        using (var picker = new FolderBrowserDialog { Description = "Antigravity IDE.exe があるフォルダーを選択してください。", ShowNewFolderButton = false })
            return picker.ShowDialog(this) == DialogResult.OK ? picker.SelectedPath : null;
    }

    void ShowError(string message) {
        MessageBox.Show(this, message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }

    async Task Run(string action) {
        if (busy) return;
        if (!Environment.Is64BitOperatingSystem) { ShowError("Windows x64 が必要です。"); return; }
        install = FindInstall();
        if (install == null) return;
        if (!File.Exists(Path.Combine(install, "Antigravity IDE.exe"))) { ShowError("選択したフォルダーに IDE が見つかりません。"); return; }
        busy = true;
        apply.Enabled = restore.Enabled = false; launch.Visible = false;
        progress.Style = ProgressBarStyle.Marquee; progress.Visible = true;
        status.Text = "準備しています…";
        var updates = new Progress<string>(message => status.Text = message);
        try {
            await Task.Run(() => Work(action, updates));
            status.Text = action == "apply" ? "日本語化が完了しました。IDE を起動できます。" : "元のファイルを復元しました。表示言語の設定は引き継がれます。";
            launch.Visible = true; AcceptButton = launch; launch.Focus();
        } catch (Exception error) {
            status.Text = "完了できませんでした。内容を確認して再試行してください。";
            ShowError(error.Message);
        } finally {
            busy = false;
            progress.Visible = false;
            apply.Enabled = restore.Enabled = true;
        }
    }

    void Work(string action, IProgress<string> updates) {
        string temp = Path.Combine(Path.GetTempPath(), "KotobaSetup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            using (var data = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using (var archive = new ZipArchive(data, ZipArchiveMode.Read)) archive.ExtractToDirectory(temp);
            string worker = Path.Combine(temp, "installer", "worker.mjs");
            var info = new ProcessStartInfo(Path.Combine(install, "Antigravity IDE.exe"),
                "\"" + worker + "\" " + action + " \"" + install + "\"") {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = temp,
                RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
            };
            info.EnvironmentVariables["ELECTRON_RUN_AS_NODE"] = "1";
            using (var process = new Process { StartInfo = info }) {
                process.OutputDataReceived += (s, e) => { if (!String.IsNullOrEmpty(e.Data)) updates.Report(e.Data); };
                process.Start();
                process.BeginOutputReadLine();
                string errors = process.StandardError.ReadToEnd();
                process.WaitForExit();
                if (process.ExitCode != 0) throw new InvalidOperationException(
                    String.IsNullOrWhiteSpace(errors) ? "処理に失敗しました。" : errors.Trim());
            }
        } finally {
            if (Directory.Exists(temp)) Directory.Delete(temp, true);
        }
    }
}
