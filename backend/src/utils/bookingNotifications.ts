import pool from '../config/db.js';
import { sendEmail } from './sendEmail.js';

type BookingDecision = 'confirmed' | 'cancelled';

export async function notifyPlayerOfBookingDecision(
    bookingId: number,
    decision: BookingDecision,
): Promise<boolean> {
    try {
        const result = await pool.query(
            `SELECT u.name AS player_name, u.email AS player_email,
                    g.name AS ground_name, b.booking_date::text AS booking_date,
                    b.start_time, b.end_time
             FROM bookings b
             JOIN users u ON u.id = b.user_id
             
             JOIN grounds g ON g.id = b.ground_id
             WHERE b.id = $1`,
            [bookingId]
        );
        const booking = result.rows[0];
        if (!booking) {
            throw new Error(`Booking ${bookingId} was not found for its status notification.`);
        }

        const confirmed = decision === 'confirmed';
        const subject = confirmed ? 'Your KhelHub booking is confirmed' : 'Your KhelHub booking was cancelled';
        const statusText = confirmed
            ? 'The ground owner confirmed your booking.'
            : 'The ground owner or administrator cancelled your booking.';
        const text = [
            `Hi ${booking.player_name},`,
            '',
            statusText,
            `Ground: ${booking.ground_name}`,
            `Date: ${booking.booking_date}`,
            `Time: ${String(booking.start_time).slice(0, 5)}–${String(booking.end_time).slice(0, 5)}`,
            '',
            'Sign in to KhelHub to view your bookings.',
        ].join('\n');

        await sendEmail(booking.player_email, subject, text);
        return true;
    } catch (error) {
        console.error(`Booking ${decision} notification failed for booking ${bookingId}:`, error);
        return false;
    }
}
