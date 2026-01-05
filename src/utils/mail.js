import Mailgen from "mailgen";
import nodemailer from "nodemailer"


const sendEmail = async (options) => {

    // Branding
    const mailGenerator = new Mailgen({
        theme: "default",
        product: {
            name: "Task Manager",
            link: "https://taskmanagelink.com"
        }
    })

    const emailTextual = mailGenerator.generatePlaintext(options.mailgenContent);
    const emailHtml = mailGenerator.generate(options.mailgenContent);

    const transporter = nodemailer.createTransport({
        host: process.env.MAILTRAP_SMPT_HOST,
        port: process.env.MAILTRAP_SMPT_PORT,
        auth: {
            user: process.env.MAILTRAP_SMPT_USER,
            pass: process.env.MAILTRAP_SMPT_PASSWORD
        }
    })

    const mail = {
        from: "mail.taskmanager@example.com",
        to: options.email,
        subject: options.subject,
        text: emailTextual, // Plain-text version of the message
        html: emailHtml, // HTML version of the message
    };

    try {
        await transporter.sendMail(mail)
    } catch (error) {
        console.error("Email service failed silently. Make sure you have provided your MAILTRAP credential in .env file")
        console.error('Error', error)
    }

}

const emailVerificationMailGenContent = (username, verificationUrl) => {
    return {
        body: {
            name: username,
            intro: "welcome to our App ! we are excited to have you onboard.",
            action: {
                instructions: "To verify email please click on the following button",
                button: {
                    color: '#22BC66',
                    text: "verify your email",
                    link: verificationUrl
                }
            },
            outro: 'Need help, or have questions? Just reply to this email, we\'d love to help.'
        }
    }
}


const forgotPasswordMailGenContent = (username, passwordResetUrl) => {
    return {
        body: {
            name: username,
            intro: "we got a request to reset the password of your account",
            action: {
                instructions: "To reset your password  click on the following button or link",
                button: {
                    color: '#22BC66',
                    text: "Reset Password",
                    link: passwordResetUrl
                }
            },
            outro: 'Need help, or have questions? Just reply to this email, we\'d love to help.'
        }
    }
}
export { emailVerificationMailGenContent, forgotPasswordMailGenContent, sendEmail }