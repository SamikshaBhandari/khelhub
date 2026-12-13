import pool from '../config/db.js';
import { sendEmail } from './sendEmail.js';

type BookingDecision = 'confirmed' | 'cancelled';

type BookingNotification = {
    player_name: string;
    player_email: string;
    owner_name: string;
    owner_email: string;
    ground_name: string;
    booking_date: string;
    start_time: string;
    end_time: string;
};

async function getBookingNotificationDetails(bookingId: number): Promise<BookingNotification> {
    const result = await pool.query(
        `SELECT player.name AS player_name, player.email AS player_email,
                owner.name AS owner_name, owner.email AS owner_email,
                g.name AS ground_name, b.booking_date::text AS booking_date,
                b.start_time, b.end_time
         FROM bookings b
         JOIN users player ON player.id = b.user_id
         JOIN grounds g ON g.id = b.ground_id
         JOIN users owner ON owner.id = g.owner_id
         WHERE b.id = $1`,
        [bookingId]
    );
    const booking: BookingNotification | undefined = result.rows[0];
    if (!booking) {
        throw new Error(`Booking ${bookingId} was not found for its status notification.`);
    }
    return booking;
}

const bookingTime = (booking: BookingNotification): string =>
    `${String(booking.start_time).slice(0, 5)}-${String(booking.end_time).slice(0, 5)}`;

export async function notifyOwnerOfBookingRequest(bookingId: number): Promise<boolean> {
    try {
        const booking = await getBookingNotificationDetails(bookingId);
        await sendEmail(
            booking.owner_email,
            'New KhelHub booking request',
            [
                `Hi ${booking.owner_name},`,
                '',
                `${booking.player_name} requested a booking at ${booking.ground_name}.`,
                `Date: ${booking.booking_date}`,
                `Time: ${bookingTime(booking)}`,
                '',
                'Sign in to KhelHub to confirm or reject this request.',
            ].join('\n')
        );
        return true;
    } catch (error) {
        console.error(`Booking request notification failed for booking ${bookingId}:`, error);
        return false;
    }
}

export async function notifyOwnerOfPlayerCancellation(bookingId: number): Promise<boolean> {
    try {
        const booking = await getBookingNotificationDetails(bookingId);
        await sendEmail(
            booking.owner_email,
            'KhelHub booking cancelled by player',
            [
                `Hi ${booking.owner_name},`,
                '',
                `${booking.player_name} cancelled their booking at ${booking.ground_name}.`,
                `Date: ${booking.booking_date}`,
                `Time: ${bookingTime(booking)}`,
            ].join('\n')
        );
        return true;
    } catch (error) {
        console.error(`Player cancellation notification failed for booking ${bookingId}:`, error);
        return false;
    }
}

export async function notifyPlayerOfBookingDecision(
    bookingId: number,
    decision: BookingDecision,
): Promise<boolean> {
    try {
        const booking = await getBookingNotificationDetails(bookingId);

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
            `Time: ${bookingTime(booking)}`,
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
