# Quicksettings Layout

Reorder the Quicksettings header and the lower extension panels in **Forge Neo** and **reForge**. The extension preserves native control sizes, model selections, and generation settings. It does not patch either WebUI, require Python packages, or download models.

## Screenshots

### Quicksettings header

Use **Edit layout**, move items within or between rows, then choose **Save and lock**. The editor does not dim or lock the underlying page.

![Quicksettings editor with two editable rows and colored action buttons](docs/images/quicksettings-editor.png)

### Lower extension panels

Use **Edit panel order** to move whole panels. The MOSS Scheduler moves with its Shift, Curve, and Sigma controls. The native Generation controls and the Script selector stay in place.

![Lower panel ordering with MOSS Scheduler and three action buttons](docs/images/panel-order.png)

## Installation

Clone into the `extensions` directory of your Forge Neo or reForge installation:

```sh
git clone https://github.com/ukr8b3g-cmyk/Quicksettings-Layout.git extensions/quicksettings-layout
```

Run the command from the WebUI root. Restart the WebUI once after installation so it loads the extension. An installed copy under the same name can be updated in place instead of installing a second copy.

## Usage

- **Header:** Open **Edit layout**, drag an item to another position or use its arrow/row buttons. Native wrapping still applies if the available width is too narrow for the chosen row.
- **Lower panels:** In txt2img or img2img, choose **Edit panel order**. Drag by the handle beside a panel. Layouts for these two tabs are saved separately.
- **Save and lock** keeps changes, **Cancel** discards the draft, and **Reset layout** restores the original order when saved. Settings are stored in the current browser for the same WebUI URL, not in your model preset.
- Some third-party UI sections that cannot be identified as a whole panel are deliberately excluded. Disable the extension from **Extensions** and restart the UI to use the native layout.

## Compatibility and verification

| Host | Verified on Windows | Limits |
| --- | --- | --- |
| [Forge Neo](https://github.com/Haoming02/sd-webui-forge-classic/tree/neo) | Live WebUI: header and lower-panel drag, saved order after reload, unchanged input values, and the shared Refresh control stays with the VAE / Text Encoder selector and is wired to both model fields. | The final shared editor, label handling and color states were additionally exercised in isolated Chromium fixtures. |
| [reForge](https://github.com/Panchovix/stable-diffusion-webui-reForge) | Live WebUI: visible Edit layout button, Row 1 / Row 2 editor, no dimming, and Text Encoder width unchanged. | Header and lower-panel persistence, Cancel, Reset, the MOSS Scheduler grip, and neutral controls outside edit mode were also checked in isolated Chromium fixtures. |
| [Upstream Forge](https://github.com/lllyasviel/stable-diffusion-webui-forge) | Source and compatible lower-panel fixture only. | The native header is left untouched; full support and live upstream Forge were not verified. |

The browser checks exercised layout only: no GPU image generation, inference-speed claims, or macOS/Linux validation. Background controls remain visible and interactive while editing.

## License

The Quicksettings Layout source code is released under the [MIT License](LICENSE). Screenshots are provided for documentation; third-party interfaces and assets shown in them remain subject to their respective terms.
