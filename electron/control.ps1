$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class HelpBuddyNative
{
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, int data, UIntPtr extraInfo);
    [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extraInfo);
    [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint mapType);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);

    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_UNICODE = 0x0004;

    private static int Width() { return Math.Max(1, GetSystemMetrics(0)); }
    private static int Height() { return Math.Max(1, GetSystemMetrics(1)); }

    private static int Px(double n, int size)
    {
        if (n < 0.0) n = 0.0;
        if (n > 1.0) n = 1.0;
        int value = (int)Math.Round(n * (size - 1));
        if (value < 0) value = 0;
        if (value >= size) value = size - 1;
        return value;
    }

    public static void Move(double nx, double ny)
    {
        SetCursorPos(Px(nx, Width()), Px(ny, Height()));
    }

    public static void Button(string button, bool down, double nx, double ny)
    {
        if (!double.IsNaN(nx) && !double.IsNaN(ny)) Move(nx, ny);
        bool right = string.Equals(button, "right", StringComparison.OrdinalIgnoreCase);
        uint flag = right
            ? (down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP)
            : (down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP);
        mouse_event(flag, 0, 0, 0, UIntPtr.Zero);
    }

    public static void Wheel(int delta)
    {
        if (delta > 1200) delta = 1200;
        if (delta < -1200) delta = -1200;
        mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, UIntPtr.Zero);
    }

    public static void Key(int vk, bool down, bool extended)
    {
        if (vk < 1 || vk > 255) return;
        byte bvk = (byte)vk;
        byte scan = (byte)MapVirtualKey((uint)vk, 0);
        uint flags = 0;
        if (extended) flags |= KEYEVENTF_EXTENDEDKEY;
        if (!down) flags |= KEYEVENTF_KEYUP;
        keybd_event(bvk, scan, flags, UIntPtr.Zero);
    }

    public static void Text(string text)
    {
        if (text == null) return;
        foreach (char ch in text)
        {
            keybd_event(0, 0, KEYEVENTF_UNICODE, UIntPtr.Zero);
            keybd_event(0, 0, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, UIntPtr.Zero);
        }
    }
}
"@

function Invoke-Line([string]$line) {
    if ([string]::IsNullOrWhiteSpace($line)) { return $true }
    $parts = $line.Trim() -split '\s+'
    switch ($parts[0]) {
        'quit' { return $false }
        'move' {
            if ($parts.Count -ge 3) {
                [HelpBuddyNative]::Move([double]::Parse($parts[1], [Globalization.CultureInfo]::InvariantCulture), [double]::Parse($parts[2], [Globalization.CultureInfo]::InvariantCulture))
            }
        }
        'button' {
            if ($parts.Count -ge 4) {
                $nx = [double]::NaN
                $ny = [double]::NaN
                if ($parts.Count -ge 6) {
                    $nx = [double]::Parse($parts[4], [Globalization.CultureInfo]::InvariantCulture)
                    $ny = [double]::Parse($parts[5], [Globalization.CultureInfo]::InvariantCulture)
                }
                [HelpBuddyNative]::Button($parts[1], $parts[2] -eq 'down', $nx, $ny)
            }
        }
        'wheel' {
            if ($parts.Count -ge 2) { [HelpBuddyNative]::Wheel([int]$parts[1]) }
        }
        'key' {
            if ($parts.Count -ge 4) {
                [HelpBuddyNative]::Key([int]$parts[1], $parts[2] -eq '1', $parts[3] -eq '1')
            }
        }
        'text' {
            if ($parts.Count -ge 2) {
                $bytes = [Convert]::FromBase64String($parts[1])
                [HelpBuddyNative]::Text([Text.Encoding]::UTF8.GetString($bytes))
            }
        }
    }
    return $true
}

try {
    [Console]::Out.WriteLine('READY')
    [Console]::Out.Flush()
    while ($true) {
        $line = [Console]::In.ReadLine()
        if ($null -eq $line) { break }
        try {
            if (-not (Invoke-Line $line)) { break }
        } catch {
            # Ignore a single bad command. Keep the helper alive.
        }
    }
} finally {
    try {
        $bytes = [byte[]]@(0x12, 0x11, 0x10, 0x0F)
    } catch {}
}
