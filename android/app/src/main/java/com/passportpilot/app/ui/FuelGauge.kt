/*
 * FuelGauge.kt: the row of small blocks that fills up like a fuel gauge.
 */
package com.passportpilot.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import com.passportpilot.app.ui.theme.GaugeEmpty

// SAFE TO CHANGE: how many blocks the gauge has.
private const val BLOCKS = 40

/**
 * percent     0 to 100, or null when there is no reading. null fades the whole gauge, so it
 *             doesn't look like an empty tank.
 * startColor  the color at the E end
 * endColor    the color at the F end
 */
@Composable
fun FuelGauge(percent: Double?, startColor: Color, endColor: Color, modifier: Modifier = Modifier) {
    Column(
        modifier
            .alpha(if (percent == null) 0.38f else 1f)
            // Screen readers already announce the number, so they can skip the drawing.
            .clearAndSetSemantics {},
    ) {
        // A Canvas is a blank area to draw shapes on.
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(14.dp)
                .clip(RoundedCornerShape(3.dp)),
        ) {
            val gap = 2.dp.toPx() // Turns dp into this phone's actual screen dots.
            val blockWidth = size.width / BLOCKS

            /** Draws the full row of blocks in one color or color blend. */
            fun drawBlocks(paint: Brush) {
                for (block in 0 until BLOCKS) {
                    drawRect(
                        brush = paint,
                        topLeft = Offset(block * blockWidth, 0f),
                        size = Size(blockWidth - gap, size.height),
                    )
                }
            }

            // First every block in gray, then the colored ones on top, cut off at the fuel level.
            drawBlocks(SolidColor(GaugeEmpty))
            if (percent != null) {
                clipRect(right = size.width * (percent / 100).toFloat()) {
                    drawBlocks(Brush.horizontalGradient(listOf(startColor, endColor), endX = size.width))
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            for (mark in listOf("E", "¼", "½", "¾", "F")) {
                Text(
                    mark,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
    }
}
