[English](README.md) | [日本語](README.ja.md)

# Debug Info

Copies a summary of a media item for bug reports, so you do not have to answer questions one by one.

![The Debug Info dialog with the report text and a coarsely pixelated picture of how the item looks in the list](docs/screenshot.webp)

## How to use

1. Right-click an item in the list and choose **Copy debug info…**.
2. Check the text that appears.
3. Press **Copy text** and paste it into your report.
4. For display problems (cropping, black bars, and so on), also attach the picture on the right: **Save image…** writes a file, **Copy image** puts it on the clipboard.

## The picture (how it looks in the list)

The thumbnail drawn in the shape of the cell you right-clicked, with the same fit. The blue frame is the cell; the dark area outside it is cropped in the list. Hatching is empty margin.

A coarse mosaic covers the whole picture, so what it shows cannot be made out; only the cropping and any black bars remain. Choose **Strong** (default), **Light**, or **None**. **None** shows the thumbnail as it is, so pick it only for pictures you are fine with sharing.

## What is included

- WhiteCanvas version, OS, and the installed extensions with their versions
- The item's record: type, file extension, file size, resolution, duration
- For videos, what the file itself says (ffprobe): container, codec, stored size, pixel aspect ratio, rotation, frame rate
- For images, the format and size read from the file
- The thumbnail: state, how it was made, and the size of the actual image
- The current view (grid / fit / masonry, columns, skin) and related settings
- A comparison of the aspect ratios of the record, the file, and the thumbnail

## What is not included

File names, folder paths, source names, tags, notes, ratings, search terms, AI prompts, and metadata embedded in the file (title, location, and so on).

Nothing is sent anywhere. The text or picture is only placed on the clipboard when you press **Copy text** or **Copy image**, and a file is only written where you choose when you press **Save image…**.

## Requirements

WhiteCanvas 0.1.5 or later.
