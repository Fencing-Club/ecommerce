import { Config } from "@remotion/cli/config"

Config.setEntryPoint("src/index.ts")
Config.setVideoImageFormat("jpeg")
Config.setJpegQuality(95)
Config.setOverwriteOutput(true)
// Draws the 3D on the graphics card.
Config.setChromiumOpenGlRenderer("angle")
// The colors every browser and player expects of HD video.
Config.setColorSpace("bt709")
Config.setPixelFormat("yuv420p")
